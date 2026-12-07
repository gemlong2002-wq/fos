/* ============================================================
   verify-pnl — ASSET 每月損益 buildMonthlyPnl 驗收斷言
   全部是整數假資料（總資產 300 萬、L 100 萬之類的整數），非真實部位。
   涵蓋：正常月、[IN:]、負 [IN:]、無紀錄月、L 過期、月初淨值 ≤ 0、跨年、
   跨 N 個月、統計（年度累計／勝率／最大單月／未標入金月數）、標記剝除。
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

const M = eval(slice('    const PNL_L_STALE_DAYS', '    // FOS 完整歷史')
  + '; ({ buildMonthlyPnl, parseInTags, stripInTags, pnlDayTs, PNL_L_STALE_DAYS })');

console.log('【標記解析】');
chk('單一 [IN:50,000]', M.parseInTags('買入[IN:50,000]').sum, 50000);
chk('負值 [IN:-200000]', M.parseInTags('[IN:-200000]').sum, -200000);
chk('多個加總', M.parseInTags('[IN:100] a [IN:-30]').sum, 70);
chk('無標記 found=false', M.parseInTags('一般備註').found, false);
chk('null 備註', M.parseInTags(null).found, false);
chk('剝除後只剩文字', M.stripInTags('買入 [IN:100000]').trim(), '買入');
chk('L 過期天數門檻', M.PNL_L_STALE_DAYS, 45);

const fos = [
  { dateId: '2025/01/15 (10:00:00)', lAmount: 1000000 },
  { dateId: '2025/02/20 (10:00:00)', lAmount: 1000000 },
  { dateId: '(SYNC) 2025/03/01', lAmount: 999 },          // 暫存筆要被略過
  { dateId: '2025/04/20 (10:00:00)', lAmount: 1000000 },
  { dateId: '2025/07/01 (10:00:00)', lAmount: 5000000 },
  { dateId: '2025/12/20 (10:00:00)', lAmount: 5000000 },
  { dateId: '2026/01/10 (10:00:00)', lAmount: 3000000 }
];
const asset = [
  { 日期: '2025/01/31', 總資產: 3000000, 備註: '' },
  { 日期: '2025/02/10', 總資產: 3100000, 備註: '[IN:50,000]' },
  { 日期: '2025/02/28', 總資產: 3300000, 備註: '買入[IN:100000]' },
  { 日期: '2025/04/25', 總資產: 3200000, 備註: '[IN:-200000]' },
  { 日期: '2025/05/31', 總資產: 3000000, 備註: '' },
  { 日期: '2025/06/30', 總資產: 3000000, 備註: '' },
  { 日期: '2025/07/05', 總資產: 4500000, 備註: '' },
  { 日期: '2025/12/31', 總資產: 4000000, 備註: '' },
  { 日期: '20260120',   總資產: 6000000, 備註: '' }
];
const R = M.buildMonthlyPnl(asset, fos);
const by = {}; R.months.forEach(m => { by[m.ym] = m; });

console.log('【月份序列】');
chk('月份數 2025-01～2026-01', R.months.length, 13);
chk('1月 起始月', by['2025-01'].status, 'base');
chk('1月 淨值', by['2025-01'].netWorth, 2000000);
console.log('【正常月＋[IN:]】');
chk('2月 狀態', by['2025-02'].status, 'ok');
chk('2月 月底取最後一筆', by['2025-02'].total, 3300000);
chk('2月 淨值變動', by['2025-02'].change, 300000);
chk('2月 入金加總', by['2025-02'].inflow, 150000);
chk('2月 損益', by['2025-02'].pnl, 150000);
chk('2月 報酬率', by['2025-02'].ret, 0.075);
chk('2月 有標記', by['2025-02'].hasIn, true);
console.log('【無紀錄月／負 [IN:]／跨月】');
chk('3月 無紀錄', by['2025-03'].status, 'none');
chk('4月 負入金', by['2025-04'].inflow, -200000);
chk('4月 損益 = -10萬 − (-20萬)', by['2025-04'].pnl, 100000);
chk('4月 跨 2 個月', by['2025-04'].spanMonths, 2);
console.log('【未標入金月】');
chk('5月 損益', by['2025-05'].pnl, -200000);
chk('5月 無標記', by['2025-05'].hasIn, false);
console.log('【L 過期】');
chk('6月 L 相差 71 天 → stale', by['2025-06'].status, 'stale');
chk('6月 相差天數', by['2025-06'].lagDays, 71);
chk('7月 月初接 5 月（跨 2 個月）', by['2025-07'].spanMonths, 2);
chk('7月 損益', by['2025-07'].pnl, -2500000);
console.log('【月初淨值 ≤ 0】');
chk('12月 月初淨值', by['2025-12'].openNetWorth, -500000);
chk('12月 報酬率 null（顯示 —）', by['2025-12'].ret, null);
chk('12月 損益', by['2025-12'].pnl, -500000);
console.log('【跨年】');
chk('2026-01 YYYYMMDD 日期可解析', by['2026-01'].status, 'ok');
chk('2026-01 用 2026/01/10 的 L', by['2026-01'].l, 3000000);
chk('2026-01 損益', by['2026-01'].pnl, 4000000);
chk('2026-01 報酬率 null', by['2026-01'].ret, null);
console.log('【統計】');
chk('2025 年度累計', R.stats.byYear['2025'], -2950000);
chk('2026 年度累計', R.stats.byYear['2026'], 4000000);
chk('有效月數', R.stats.validCount, 6);
chk('勝率', R.stats.winRate, 0.5);
chk('最大單月獲利月份', R.stats.maxGain.ym, '2026-01');
chk('最大單月虧損月份', R.stats.maxLoss.ym, '2025-07');
chk('含未標入金月份數', R.stats.untaggedCount, 4);
console.log('【邊界】');
chk('空資料 → 無月份', M.buildMonthlyPnl([], fos).months.length, 0);
chk('沒有 FOS → 全部 stale', M.buildMonthlyPnl(asset.slice(0, 1), []).months[0].status, 'stale');
const before = JSON.stringify(asset);
M.buildMonthlyPnl(asset, fos);
chk('不改輸入陣列', JSON.stringify(asset) === before, true);

console.log('【顯示剝除】');
chk('回放序列剝除 [IN:]', /note: String\(\(r && r\.備註\) \|\| ''\)\.replace\(\/\\s\*\\\[IN:/.test(H), true);

console.log(`\n斷言 ${count} 條，失敗 ${fail} 條`);
console.log(fail ? '>>> 有失敗' : '>>> 全部通過');
process.exit(fail ? 1 : 0);
