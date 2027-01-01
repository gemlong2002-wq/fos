/* ============================================================
   verify-pnl — ASSET 每月損益 buildMonthlyPnl（v1.1 純總資產口徑）驗收斷言
   全部是整數假資料（總資產 100 萬上下），非真實部位。
   涵蓋：純總資產損益、月底取最後一筆、無紀錄月、跨 N 個月、
   三種範圍（近一年／2025／2024）、跨年月初取值、無前期資料、
   上期 ≤ 0 報酬率 null、統計（累計／勝率／最大單月）、回放剝除 [IN:]。
   「今天」固定為 2026/01/15，結果不隨執行日期變動。
   ============================================================ */
const fs = require('fs');
const path = require('path');
const TARGET = process.argv[2] ? path.resolve(process.cwd(), process.argv[2]) : path.resolve(__dirname, '..', 'index.html');
const H = fs.readFileSync(TARGET, 'utf8');
let fail = 0, count = 0;
const chk = (n, a, e) => {
  count++;
  const ok = String(a) === String(e);
  if (!ok) fail++;
  console.log('   ', n.padEnd(40), '預期', String(e).padStart(12), '實際', String(a).padStart(12), ok ? '✓' : '✗');
};
const slice = (from, to) => { const i = H.indexOf(from); if (i < 0) throw new Error('anchor missing: ' + from); return H.slice(i, H.indexOf(to, i + from.length)); };

const M = eval(slice('    const PNL_RANGES', '    const MonthlyPnlCard')
  + '; ({ buildMonthlyPnl, buildMonthDetails, buildDailyCalendar, buildAnnualReport, scoreAnnualReport, pnlDayTs, PNL_RANGES, PNL_RANGE_KEY })');
const TODAY = new Date(2026, 0, 15);

const asset = [
  { 日期: '2023/11/30', 總資產: 1000000 },
  { 日期: '2024/01/10', 總資產: 1100000 },
  { 日期: '2024/01/31', 總資產: 1200000 },
  { 日期: '2024/03/31', 總資產: 1150000 },
  { 日期: '2024/12/31', 總資產: 1500000 },
  { 日期: '2025/01/31', 總資產: 1400000 },
  { 日期: '2025/06/30', 總資產: 0 },
  { 日期: '2025/07/31', 總資產: 300000 },
  { 日期: '20260105',   總資產: 400000 }
];
const idx = (R) => { const o = {}; R.months.forEach(m => { o[m.ym] = m; }); return o; };

console.log('【設定】');
chk('範圍選項', M.PNL_RANGES.join(','), 'last12,2025,2024');
chk('localStorage key', M.PNL_RANGE_KEY, 'fos_pnl_range');

console.log('【2024 年】');
const A = M.buildMonthlyPnl(asset, '2024', TODAY), a = idx(A);
chk('月份數', A.months.length, 12);
chk('範圍起', A.from, '2024-01');
chk('範圍迄', A.to, '2024-12');
chk('1月 月初取範圍外 2023-11', a['2024-01'].openTotal, 1000000);
chk('1月 月底取最後一筆', a['2024-01'].total, 1200000);
chk('1月 損益', a['2024-01'].pnl, 200000);
chk('1月 跨 2 個月', a['2024-01'].spanMonths, 2);
chk('1月 報酬率', a['2024-01'].ret, 0.2);
chk('2月 無紀錄', a['2024-02'].status, 'none');
chk('3月 損益（跨 2 個月）', a['2024-03'].pnl + '/' + a['2024-03'].spanMonths, '-50000/2');
chk('12月 損益（跨 9 個月）', a['2024-12'].pnl + '/' + a['2024-12'].spanMonths, '350000/9');
chk('無紀錄月數', A.months.filter(m => m.status === 'none').length, 9);
chk('累計', A.stats.total, 500000);
chk('勝率 2/3', A.stats.winCount + '/' + A.stats.validCount, '2/3');
chk('最大單月獲利', A.stats.maxGain.ym, '2024-12');
chk('最大單月虧損', A.stats.maxLoss.ym + ' ' + A.stats.maxLoss.pnl, '2024-03 -50000');

console.log('【2025 年（跨年月初）】');
const B = M.buildMonthlyPnl(asset, '2025', TODAY), b = idx(B);
chk('1月 月初 = 2024/12 月底', b['2025-01'].openTotal, 1500000);
chk('1月 損益', b['2025-01'].pnl, -100000);
chk('1月 跨月數 1（不標跨）', b['2025-01'].spanMonths, 1);
chk('6月 損益（跨 5 個月）', b['2025-06'].pnl + '/' + b['2025-06'].spanMonths, '-1400000/5');
chk('7月 上期 0 → 報酬率 null', b['2025-07'].ret, null);
chk('7月 損益', b['2025-07'].pnl, 300000);
chk('累計', B.stats.total, -1200000);
chk('勝率', B.stats.winRate.toFixed(4), (1 / 3).toFixed(4));
chk('最大單月虧損', B.stats.maxLoss.ym, '2025-06');

console.log('【近一年（今天 2026/01/15）】');
const C = M.buildMonthlyPnl(asset, 'last12', TODAY), c = idx(C);
chk('月份數', C.months.length, 12);
chk('範圍', C.from + '～' + C.to, '2025-02～2026-01');
chk('含本月 2026-01', c['2026-01'].status, 'ok');
chk('6月 月初往範圍外找 2025-01', c['2025-06'].openTotal + '/' + c['2025-06'].spanMonths, '1400000/5');
chk('2026-01 跨年損益', c['2026-01'].pnl + '/' + c['2026-01'].spanMonths, '100000/6');
chk('累計', C.stats.total, -1000000);
chk('未知範圍值 → 近一年', M.buildMonthlyPnl(asset, 'xxx', TODAY).from, '2025-02');

console.log('【無前期資料／開始記錄前的月份不列出（2026-12-22）】');
const D = idx(M.buildMonthlyPnl(asset.slice(3), '2024', TODAY));
chk('第一筆紀錄（3月）之前的月份不列出', D['2024-01'] === undefined && D['2024-02'] === undefined, true);
chk('範圍從第一筆紀錄的月份起算', M.buildMonthlyPnl(asset.slice(3), '2024', TODAY).from, '2024-03');
chk('3月 無前期資料', D['2024-03'].status, 'noprev');
chk('12月 接 3 月計算', D['2024-12'].pnl, 350000);
const E = M.buildMonthlyPnl([], '2024', TODAY);
chk('空資料 → 全部無紀錄', E.months.every(m => m.status === 'none'), true);
chk('空資料 勝率 null', E.stats.winRate, null);

console.log('【月份明細 buildMonthDetails】');
const DR = [
  { 日期: '2024/01/10', 台股: 500000, 美股: 300000, 加密貨幣: 200000, 總資產: 1000000 },
  { 日期: '2024/01/31', 台股: 600000, 美股: 300000, 加密貨幣: 100000, 總資產: 1000000 },
  { 日期: '2024/03/15', 台股: 650000, 美股: 350000, 加密貨幣: 50000,  總資產: 1050000 },
  { 日期: '2024/03/31', 台股: 700000, 美股: 280000, 加密貨幣: 120000, 總資產: 1100000 },
  { 日期: 'bad-date',   台股: 1,      美股: 1,      加密貨幣: 1,      總資產: 3 }
];
const MD = M.buildMonthDetails(DR);
chk('明細月份', Object.keys(MD).join(','), '2024-01,2024-03');
chk('首月無月初', MD['2024-01'].open, null);
chk('首月筆數', MD['2024-01'].count, 2);
chk('3月 月初取 1 月最後一筆', MD['2024-03'].open.date + '/' + MD['2024-03'].open.tw, '2024/01/31/600000');
chk('3月 月底取最後一筆', MD['2024-03'].close.date, '2024/03/31');
chk('3月 跨月', MD['2024-03'].spanMonths, 2);
chk('3月 台股變動', MD['2024-03'].delta.tw, 100000);
chk('3月 美股變動', MD['2024-03'].delta.us, -20000);
chk('3月 加密變動', MD['2024-03'].delta.cr, 20000);
chk('3月 總資產變動＝每月損益', MD['2024-03'].delta.total, M.buildMonthlyPnl(DR, '2024', TODAY).months[2].pnl);
chk('缺欄位視為 0', M.buildMonthDetails([{ 日期: '2024/05/01', 總資產: 10 }])['2024-05'].close.us, 0);


console.log('【每日損益月曆】');
const DC = [
  { 日期: '2026/11/27', 總資產: 1000000 },
  { 日期: '2026/12/01', 總資產: 1020000 },
  { 日期: '2026/12/01', 總資產: 1050000 },
  { 日期: '2026/12/03', 總資產: 1000000 },
  { 日期: '2026/12/06', 總資產: 990000 },
  { 日期: '20261231',   總資產: 1100000 }
];
const C12 = M.buildDailyCalendar(DC, 2026, 12);
const cellOf = (C, label) => { for (const w of C.weeks) for (const c of w.cells) if (c.inMonth && c.label === label) return c; return null; };
chk('週數（12月）', C12.weeks.length, 5);
chk('第一週從 11/30 週一開始', C12.weeks[0].cells[0].label, '11/30');
chk('11/30 不屬本月', C12.weeks[0].cells[0].inMonth, false);
chk('同日取最後一筆', cellOf(C12, '12/1').rec.total, 1050000);
chk('12/1 損益對前一筆(11/27)', cellOf(C12, '12/1').rec.pnl, 50000);
chk('12/3 損益對 12/1', cellOf(C12, '12/3').rec.pnl, -50000);
chk('無紀錄日為 null', cellOf(C12, '12/2').rec, null);
chk('第一週週損益含週日 12/6', C12.weeks[0].pnl, -10000);
chk('12/31 對 12/6', cellOf(C12, '12/31').rec.pnl, 110000);
chk('月損益', C12.monthSpan.pnl, 100000);
chk('月報酬率', C12.monthSpan.ret.toFixed(4), '0.1000');
chk('最早月份', C12.firstYm.y + '-' + C12.firstYm.m, '2026-11');
chk('最新月份', C12.lastYm.y + '-' + C12.lastYm.m, '2026-12');
const C11 = M.buildDailyCalendar(DC, 2026, 11);
chk('第一筆無前期 → 損益 null', cellOf(C11, '11/27').rec.pnl, null);
chk('無前期月損益 null', C11.monthSpan.pnl, null);
chk('無紀錄月份', M.buildDailyCalendar(DC, 2026, 10).monthSpan.has, false);
const dcBefore = JSON.stringify(DC); M.buildDailyCalendar(DC, 2026, 12);

console.log('【年度成績單 buildAnnualReport】');
const AR = [
  { 日期: '2025/12/31', 總資產: 1000000, 台股: 600000, 美股: 300000, 加密貨幣: 100000 },
  { 日期: '2026/01/05', 總資產: 1100000, 台股: 650000, 美股: 330000, 加密貨幣: 120000, bmAlpha: 5, bmMix: 5 },
  { 日期: '2026/01/06', 總資產: 990000, 台股: 600000, 美股: 300000, 加密貨幣: 90000, bmAlpha: -8, bmMix: -2 },
  { 日期: '2026/02/02', 總資產: 1400000, 台股: 900000, 美股: 380000, 加密貨幣: 120000, bmAlpha: 40, bmMix: 1.41 },
  { 日期: '2026/03/02', 總資產: 1540000, 台股: 1000000, 美股: 400000, 加密貨幣: 140000, bmAlpha: 5, bmMix: 5 },
  { 日期: '2026/12/31', 總資產: 2100000, 台股: 1300000, 美股: 500000, 加密貨幣: 300000 }
];
const Y = M.buildAnnualReport(AR, 2026, new Date(2027, 0, 1));
chk('年份清單', Y.years.join(','), '2025,2026');
chk('有資料', Y.has, true);
chk('年初取上年底', Y.open.total, 1000000);
chk('年底取最後一筆', Y.close.total, 2100000);
chk('資產成長（含入金）', Y.growth, 1100000);
chk('資產成長率', Y.growthRet.toFixed(2), '1.10');
chk('扣本金進出報酬（排除 >15%）', Y.trueRet.toFixed(4), (1.1 * 0.9 * 1.1 - 1).toFixed(4));
chk('排除筆數', Y.excluded, 1);
chk('vs 大盤', Y.excess.toFixed(4), ((1.1 * 0.9 * 1.1) / (1.05 * 0.98 * 1.05) - 1).toFixed(4));
chk('最大回撤（1/5 峰 → 1/6 谷）', Y.drawdown.depth.toFixed(2), '-0.10');
chk('回撤峰日', Y.drawdown.peak, '2026/01/05');
chk('回撤未收復（排除本金進出後 1.089 < 前高 1.1）', Y.drawdown.recovered, null);
chk('最佳單日不含本金進出日（12/31 +36% 視為入金）', Y.bestDay.date, '2026/03/02');
chk('最差單日', Y.worstDay.date, '2026/01/06');
chk('台股貢獻', Y.parts[0].delta, 700000);
chk('加密貢獻', Y.parts[2].delta, 200000);
chk('里程碑 200 萬', Y.milestones.map(m => m.level + '@' + m.date).join(','), '2000000@2026/12/31');
chk('月份勝率來自每月損益', Y.monthStats.validCount, 4);
chk('無紀錄年份', M.buildAnnualReport(AR, 2024, new Date(2027, 0, 1)).has, false);
const Y25 = M.buildAnnualReport(AR, 2025, new Date(2027, 0, 1));
chk('首年無前期 → partial', Y25.partial, true);
chk('首年第一筆不算里程碑', Y25.milestones.length, 0);
console.log('【年度評分 scoreAnnualReport】');
const SC = M.scoreAnnualReport({ has: true, growthRet: 0.5, trueRet: 0.25, excess: 0.1, drawdown: null, monthStats: { winRate: 1 } });
chk('全滿 → 100 分 S', SC.total + SC.grade, '100S');
const SC2 = M.scoreAnnualReport({ has: true, growthRet: 0.25, trueRet: 0.125, excess: 0, drawdown: { depth: -0.2 }, monthStats: { winRate: 0.5 } });
chk('各項一半 → 50 分 D', SC2.total + SC2.grade, '50D');
const SC3 = M.scoreAnnualReport({ has: true, growthRet: 0.5, trueRet: null, excess: null, drawdown: null, monthStats: { winRate: 1 } });
chk('缺兩項 → 權重重分仍 100', SC3.total, 100);
chk('缺資料項標 null', SC3.items[1].pts, null);
chk('負報酬不扣成負分', M.scoreAnnualReport({ has: true, growthRet: -0.3, trueRet: -0.3, excess: -0.5, drawdown: { depth: -0.6 }, monthStats: { winRate: 0 } }).total, 0);
chk('無資料 → null', M.scoreAnnualReport({ has: false }), null);
chk('不改輸入陣列（月曆）', JSON.stringify(DC) === dcBefore, true);

console.log('【其他】');
const before = JSON.stringify(asset);
M.buildMonthlyPnl(asset, 'last12', TODAY);
chk('不改輸入陣列', JSON.stringify(asset) === before, true);
chk('不再讀 FOS 歷史（卡片無 getHistoryData）', /MonthlyPnlCard[\s\S]*?getHistoryData[\s\S]*?const AssetTerminal/.test(H.slice(H.indexOf('const MonthlyPnlCard'), H.indexOf('const AssetTerminal') + 30)), false);
chk('回放序列剝除 [IN:]', /note: String\(\(r && r\.備註\) \|\| ''\)\.replace\(\/\\s\*\\\[IN:/.test(H), true);

console.log(`\n斷言 ${count} 條，失敗 ${fail} 條`);
console.log(fail ? '>>> 有失敗' : '>>> 全部通過');
process.exit(fail ? 1 : 0);
