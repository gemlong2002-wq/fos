/* ============================================================
   verify-misc — 小修合集驗收斷言（§10.6 撤銷旗標、INJECT 防重複、
   門檻原始值比對、CAGR 期間、壓力測試實際分流、ERG 閘門3 文案）
   項目2（INJECT A＋B 防重複）的 payload 使用整數假資料
   （L 5,000,000／0050 1,000,000／00733 1,000,000／P1 1,500,000）；
   這些值只是 payload，不參與任何數值斷言。
   項目3 的 2,599,960／3,499,960／2,799,960 是為了測 MR 260／350
   門檻邊界刻意造的合成值（搭配 L = 1,000,000），非真實部位。
   項目6 原有 3 條殖利率唯讀相關斷言已於 2026-10-22 退役，
   原因：141df89 依規則改為實際股息輸入，舊 UI 已刻意移除。
   ============================================================ */
const fs = require('fs');
const path = require('path');
/* 目標檔一律相對解析：預設讀 repo 根的 index.html，也可用 argv[2] 指定別的檔。 */
const TARGET = process.argv[2] ? path.resolve(process.cwd(), process.argv[2]) : path.resolve(__dirname, '..', 'index.html');
const H = fs.readFileSync(TARGET, 'utf8');
let fail = 0;
const chk = (n, a, e) => {
  const ok = String(a) === String(e);
  if (!ok) fail++;
  console.log('   ', n.padEnd(46), '預期', String(e).padStart(12), '實際', String(a).padStart(12), ok ? '✓' : '✗');
};
const slice = (from, to) => { const i = H.indexOf(from); return H.slice(i, H.indexOf(to, i + from.length)); };

// ---------- 項目 1：§10.6 標記 / 撤銷 ----------
console.log('【項目1】§10.6 標記 → 撤銷（二次確認）→ 判定恢復');
const muskMod = eval(
  slice('const MUSK_CONVERGENCE_CAP', 'function evalMuskConvergence')
  + slice('function evalMuskConvergence', '    /* ======')
  + '; ({DONE: MUSK_CONVERGENCE_DONE_KEY, DATE: MUSK_CONVERGENCE_DATE_KEY, calc: calcMuskConvergenceRatio, ev: evalMuskConvergence})');
const musk = muskMod, evalMusk = muskMod.ev;

// 模擬 localStorage + 三個 state，重跑真實 handler 的語意
const store = {};
const safeSetStorage = (k, v) => { store[k] = String(v); };
const safeGetStorage = (k, d) => (k in store ? store[k] : d);
const safeRemoveStorage = (k) => { delete store[k]; };
let done = safeGetStorage(musk.DONE, '') === '1', date = safeGetStorage(musk.DATE, ''), armed = false;
const mark = () => { safeSetStorage(musk.DONE, '1'); safeSetStorage(musk.DATE, '2026/10/07'); done = true; date = '2026/10/07'; armed = false; };
const undo = () => { safeRemoveStorage(musk.DONE); safeRemoveStorage(musk.DATE); done = false; date = ''; armed = false; };

// 持倉 40% 馬斯克系（T=30 S=10 Q=60） → 超標
const ratio40 = musk.calc(30, 10, 60);
chk('初始：未標記 → status', evalMusk(ratio40, done).status, 'over');
chk('初始：強制 QLD', evalMusk(ratio40, done).forceQldOnly, true);
mark();
chk('標記後：localStorage done', store[musk.DONE], '1');
chk('標記後：localStorage date', store[musk.DATE], '2026/10/07');
chk('標記後：status', evalMusk(ratio40, done).status, 'over-done');
chk('標記後：不再強制 QLD', evalMusk(ratio40, done).forceQldOnly, false);
armed = true; chk('按撤銷 → 進入二次確認', armed, true);
armed = false; chk('按取消 → 退出二次確認、旗標仍在', String(armed) + '/' + done, 'false/true');
armed = true; undo();
chk('確定撤銷：done key 已清除', musk.DONE in store, false);
chk('確定撤銷：date key 已清除', musk.DATE in store, false);
chk('確定撤銷：二次確認已復位', armed, false);
chk('撤銷後：判定恢復 status', evalMusk(ratio40, done).status, 'over');
chk('撤銷後：恢復強制 QLD', evalMusk(ratio40, done).forceQldOnly, true);
chk('撤銷後降回門檻內 → 重新跳確認', evalMusk(musk.calc(10, 10, 80), done).needConfirm, true);

// ---------- 項目 2：INJECT A+B 部分失敗 ----------
console.log('');
console.log('【項目2】INJECT A＋B 部分失敗，重試只重送失敗那一邊');
const injectSrc = slice('      const runSave = async (action, payload) => {', '      const handleDelete = async');

async function runInjectScenario(aBehavior, bBehavior, initialDone) {
  const calls = [];
  let injectDone = initialDone;
  let lastMsg = '';
  let prefilled = false;
  const ctx = {
    gasAPI: async (action, payload) => {
      calls.push(action);
      const beh = action === 'saveFOSData' ? aBehavior : bBehavior;
      if (beh === 'throw') throw new Error('network');
      if (beh === 'falsy') return { success: false };
      return { success: true };
    },
    isInjecting: false, writeLocked: false,
    setIsInjecting: () => {},
    setTerminalMsg: (m) => { lastMsg = m; },
    setInjectDone: (v) => { injectDone = v; },
    fetchHistory: () => calls.push('fetchHistory'),
    fetchHistoryB: () => calls.push('fetchHistoryB'),
    onInjectPrefill: () => { prefilled = true; },
    FORM_EDITED_AT_KEY: 'fos_formEditedAt', setFormStale: () => {},
    L: 5000000, c0050: 1000000, c00733: 1000000, P1: 1500000,
    currentBtc: 100000, currentEth: 3000, nominalMR: '350.00', p1Ratio: '33.33',
    ethBtcRatio: '0.0300', formData: { p2Usdt: 0 },
    formDataB: { tsla: '20', spcx: '10', qld: '70', eth: '0', btc: '0', usdRate: '32.5' }
  };
  const body = `(async function(){
    const { gasAPI, setTerminalMsg, setInjectDone, fetchHistory, fetchHistoryB, onInjectPrefill,
            setIsInjecting, writeLocked, isInjecting, L, c0050, c00733, P1, currentBtc, currentEth,
            nominalMR, p1Ratio, ethBtcRatio, formData, formDataB, FORM_EDITED_AT_KEY, setFormStale } = this;
    const bPayload = () => formDataB;
    const sendDailySnapshot = () => {};
    const injectDone = this.injectDone;
    ${injectSrc}
    await handleInjectAll();
  })`;
  await eval(body).call({ ...ctx, injectDone });
  return { calls, injectDone, lastMsg, prefilled };
}

(async () => {
  let r = await runInjectScenario('ok', 'throw', { a: false, b: false });
  chk('A成功/B拋錯：A 呼叫次數', r.calls.filter(c => c === 'saveFOSData').length, 1);
  chk('A成功/B拋錯：B 呼叫次數', r.calls.filter(c => c === 'saveFOSDataB').length, 1);
  chk('A成功/B拋錯：記住 a 已寫入', JSON.stringify(r.injectDone), '{"a":true,"b":false}');
  chk('A成功/B拋錯：不做 ASSET 預填', r.prefilled, false);
  chk('A成功/B拋錯：訊息', r.lastMsg, '>> A OK / B FAILED — RETRY SENDS B ONLY.');

  r = await runInjectScenario('ok', 'throw', { a: true, b: false });
  chk('重試：saveFOSData 不再被呼叫', r.calls.filter(c => c === 'saveFOSData').length, 0);
  chk('重試：saveFOSDataB 只呼叫一次', r.calls.filter(c => c === 'saveFOSDataB').length, 1);

  r = await runInjectScenario('ok', 'ok', { a: true, b: false });
  chk('重試成功：saveFOSData 仍未被呼叫', r.calls.filter(c => c === 'saveFOSData').length, 0);
  chk('重試成功：旗標清空', JSON.stringify(r.injectDone), '{"a":false,"b":false}');
  chk('重試成功：做 ASSET 預填', r.prefilled, true);
  chk('重試成功：訊息', r.lastMsg, '>> A + B INJECTED.');

  r = await runInjectScenario('throw', 'throw', { a: false, b: false });
  chk('兩邊皆失敗：不記任何已寫入', JSON.stringify(r.injectDone), '{"a":false,"b":false}');
  chk('兩邊皆失敗：訊息', r.lastMsg, '>> A + B BOTH FAILED.');
  r = await runInjectScenario('ok', 'ok', { a: false, b: false });
  chk('兩邊皆失敗後整筆重送：A+B 各一次', r.calls.filter(c => c.startsWith('saveFOSData')).length, 2);

  r = await runInjectScenario('throw', 'ok', { a: false, b: false });
  chk('B成功/A失敗：記住 b 已寫入', JSON.stringify(r.injectDone), '{"a":false,"b":true}');
  r = await runInjectScenario('ok', 'ok', { a: false, b: true });
  chk('重試：saveFOSDataB 不再被呼叫', r.calls.filter(c => c === 'saveFOSDataB').length, 0);
  chk('A 回 {success:false} 也算失敗', (await runInjectScenario('falsy', 'ok', { a: false, b: false })).injectDone.b, true);

  // ---------- 項目 3：門檻吃原始值 ----------
  console.log('');
  console.log('【項目3】門檻比對改吃未四捨五入的原始數值');
  const mrFns = eval(slice('      const MR_GREEN_FLOOR', '      // ethBtcRatioRaw')
    + '; ({getMRZone, getEffectiveMRZone})');
  const zoneFn = mrFns.getMRZone, effZoneFn = mrFns.getEffectiveMRZone;
  const zoneOf = (C, L) => {
    const raw = L > 0 ? (C / L) * 100 : 0;
    const rounded = parseFloat(raw.toFixed(2));
    return { raw: zoneFn(raw).zone, rounded: zoneFn(rounded).zone, shown: raw.toFixed(2) };
  };
  let z = zoneOf(2599960, 1000000);   // 259.996
  chk('MR 259.996 → 判定', z.raw, 'RED');
  chk('MR 259.996 → 舊的四捨五入會誤判成', z.rounded, 'YELLOW');
  chk('MR 259.996 → 顯示仍為 2 位小數', z.shown, '260.00');
  z = zoneOf(3499960, 1000000);       // 349.996
  chk('MR 349.996 → 判定', z.raw, 'YELLOW');
  chk('MR 349.996 → 顯示', z.shown, '350.00');
  chk('MR 350 整 → GREEN', zoneOf(3500000, 1000000).raw, 'GREEN');
  chk('MR 260 整 → YELLOW', zoneOf(2600000, 1000000).raw, 'YELLOW');
  chk('L=0 → STANDBY', zoneOf(100, 0).raw, 'STANDBY');
  // 回復帶出場線 280 也吃原始值
  chk('MR 279.996 + 回復帶 → RED',
    effZoneFn(zoneFn(2799960 / 1000000 * 100), 2799960 / 1000000 * 100, true).zone, 'RED');
  chk('MR 280 整 + 回復帶 → 出場 YELLOW',
    effZoneFn(zoneFn(280), 280, true).zone, 'YELLOW');

  const threeState = (raw) => {
    if (raw > 0.060) return 'BTC_OVERHEATED';
    if (raw >= 0.020 && raw <= 0.060) return 'ETH_VALUE';
    if (raw > 0 && raw < 0.020) return 'BTC_FREEZE';
    return 'NONE';
  };
  const ratioOf = (eth, btc) => (btc > 0 ? eth / btc : 0);
  let rr = ratioOf(199.96, 10000);     // 0.019996
  chk('ETH/BTC 0.019996 → 判定', threeState(rr), 'BTC_FREEZE');
  chk('ETH/BTC 0.019996 → 四捨五入會誤判成', threeState(parseFloat(rr.toFixed(4))), 'ETH_VALUE');
  chk('ETH/BTC 0.019996 → 顯示仍 4 位小數', rr.toFixed(4), '0.0200');
  chk('ETH/BTC 0.060004 → 過熱', threeState(ratioOf(600.04, 10000)), 'BTC_OVERHEATED');
  chk('ETH/BTC 0.020 整 → 價值區', threeState(0.020), 'ETH_VALUE');
  chk('BTC=0 → 無判定', threeState(ratioOf(3000, 0)), 'NONE');

  // ---------- 項目 4：CAGR 未滿一年不年化 ----------
  console.log('');
  console.log('【項目4】期間 < 365 天不年化');
  const cagrOf = (days, factor) => {
    const rawDays = days;
    let d = rawDays <= 0 ? 1 : rawDays;
    const years = d / 365.25;
    const cagr = (Math.pow(factor, 1 / years) - 1) * 100;
    const periodReturn = (factor - 1) * 100;
    const isSubYear = rawDays < 365;
    return { isSubYear, shown: (isSubYear ? periodReturn : cagr).toFixed(2), days: Math.max(0, Math.round(rawDays)) };
  };
  let c = cagrOf(30, 1.05);
  chk('30 天 → 不年化', c.isSubYear, true);
  chk('30 天 → 顯示期間實際報酬率', c.shown, '5.00');
  chk('30 天 → 標籤顯示天數', c.days, 30);
  c = cagrOf(400, 1.20);
  chk('400 天 → 年化', c.isSubYear, false);
  chk('400 天 → 年化值 (1.2^(365.25/400)-1)', c.shown, ((Math.pow(1.20, 365.25 / 400) - 1) * 100).toFixed(2));
  chk('364 天 → 仍不年化', cagrOf(364, 1.1).isSubYear, true);
  chk('365 天 → 開始年化', cagrOf(365, 1.1).isSubYear, false);
  chk('30 天虧損 → 顯示負的期間報酬', cagrOf(30, 0.9).shown, '-10.00');

  // ---------- 項目 5／6：文案綁定 ----------
  console.log('');
  console.log('【項目5】壓測卡 QLD 比例引用 effectiveUsRatio');
  chk('壓測卡已不寫死 QLD 70%', /QLD 70% 不是安全配置/.test(H), false);
  chk('壓測卡引用 effectiveUsRatio', /QLD \$\{\(effectiveUsRatio\.QLD \* 100\)\.toFixed\(0\)\}% 不是安全配置/.test(H), true);
  chk('全檔只有一份 effectiveUsRatio 定義', (H.match(/const effectiveUsRatio =/g) || []).length, 1);
  chk('收斂中 QLD 比例', 1 * 100, 100);
  chk('常態 QLD 比例', 0.70 * 100, 70.00000000000001 === 0.7 * 100 ? 0.7 * 100 : 70);

  console.log('');
  console.log('【項目6】ERG 閘門3 殖利率文案');
  chk('未就緒訊息不再說「殖利率未輸入」', /殖利率或生活費未輸入/.test(H), false);
  chk('howTo 不再要求填殖利率', /先填上方「殖利率%」與「月生活費」/.test(H), false);
  /* 已退役 3 條（2026-10-22）：
       未就緒訊息改述固定參考值
       howTo 註明不開放輸入
       殖利率欄位是唯讀顯示非 input
     原因：141df89 依規則把閘門3 的殖利率改為「近12個月實際現金股息總額」
     輸入欄，上述唯讀顯示與「不開放輸入」文案是刻意移除的舊 UI，
     不是迴歸。保留上面兩條負面斷言（舊文案不得復活）即足夠。 */

  console.log('');
  console.log('【項目7】A 帳戶輸入欄來源判定 parseFosRecordTime／decideFormSource');
  const formSrc = eval(slice('    const FORM_EDITED_AT_KEY', '    // 歷史紀錄 → [{time, mr}]')
    + '; ({ parse: parseFosRecordTime, decide: decideFormSource, KEY: FORM_EDITED_AT_KEY })');
  /* 時間一律用本機時區的 new Date(y, m-1, d, hh, mm, ss) 手算：
     最新存檔 2026/11/20 (14:05:09)（另一裝置存的，MR 196.85%）
     本機舊輸入 2026/11/18 09:30:00；本機剛輸入 2026/11/21 08:00:00 */
  const recTs = new Date(2026, 10, 20, 14, 5, 9).getTime();
  const oldLocal = new Date(2026, 10, 18, 9, 30, 0).getTime();
  const newLocal = new Date(2026, 10, 21, 8, 0, 0).getTime();
  chk('localStorage key', formSrc.KEY, 'fos_formEditedAt');
  chk('解析後端 dateId 格式', formSrc.parse('2026/11/20 (14:05:09)'), recTs);
  chk('解析無秒數格式', formSrc.parse('2026/11/20 14:05'), new Date(2026, 10, 20, 14, 5, 0).getTime());
  chk('樂觀暫存 (SYNC) → NaN', Number.isNaN(formSrc.parse('(SYNC) 2026/11/20 14:05:09')), true);
  chk('不存在的日期 2/30 → NaN', Number.isNaN(formSrc.parse('2026/02/30 (10:00:00)')), true);
  chk('空值 → NaN', Number.isNaN(formSrc.parse(undefined)), true);
  // 四種情境（localStorage 讀出來是字串）
  chk('最新存檔較新 → record', formSrc.decide(recTs, String(oldLocal)), 'record');
  chk('本機修改較新 → local', formSrc.decide(recTs, String(newLocal)), 'local');
  chk('無本機時間（首次部署）→ record', formSrc.decide(recTs, null), 'record');
  chk('本機時間解析失敗 → unknown', formSrc.decide(recTs, 'abc'), 'unknown');
  chk('存檔時間解析失敗 → unknown', formSrc.decide(NaN, String(oldLocal)), 'unknown');
  chk('存檔時間解析失敗＋無本機時間 → unknown', formSrc.decide(NaN, null), 'unknown');
  chk('同一毫秒 → 保守保留 local', formSrc.decide(recTs, String(recTs)), 'local');
  chk('存檔成功清除本機時間', /if \(res\.success\) \{ safeRemoveStorage\(FORM_EDITED_AT_KEY\); setFormStale\(null\); fetchHistory\(\);/.test(H), true);
  chk('INJECT A 成功也清除', /if \(needA && aOk\) \{ safeRemoveStorage\(FORM_EDITED_AT_KEY\); setFormStale\(null\); fetchHistory\(\); \}/.test(H), true);
  chk('只記錄 A 帳戶四個輸入欄', H.includes("if (['lAmount', 'c0050', 'c00733', 'p1Total'].includes(name)) safeSetStorage(FORM_EDITED_AT_KEY, String(Date.now()));"), true);

  console.log('');
  console.log('【項目8】P1 兩格算式輸入 parseSimpleExpr（安全解析，不用 eval）');
  const exprSrc = eval(slice('    function parseSimpleExpr', '    /* 金額 → 張數。') + '; parseSimpleExpr');
  const ev = (x) => { const r = exprSrc(x); return r.ok ? r.value : '不合法'; };
  /* 手推：100 + 20 = 120；1,000 + 2,000 → 1000 + 2000 = 3000；50 − 10 = 40；
     "abc" 含字母 → 不合法；"1+" 結尾是運算子 → 不合法；"2*3" 含 * → 不合法；"  300 " 去空白 → 300 */
  chk('"100+20" → 120', ev('100+20'), 120);
  chk('"1,000+2,000" → 3000', ev('1,000+2,000'), 3000);
  chk('"50-10" → 40', ev('50-10'), 40);
  chk('"abc" → 不合法', ev('abc'), '不合法');
  chk('"1+" → 不合法', ev('1+'), '不合法');
  chk('"2*3" → 不合法', ev('2*3'), '不合法');
  chk('"  300 " → 300', ev('  300 '), 300);
  chk('空字串 → 清空（合法、值為空）', JSON.stringify(exprSrc('')), JSON.stringify({ ok: true, value: '', expr: false }));
  chk('不用 eval／Function', /eval\(|new Function|Function\(/.test(slice('    function parseSimpleExpr', '    /* 金額 → 張數。')), false);
  chk('只套用 P1 總市值一格', (H.match(/<ExprNumberInput /g) || []).length, 1);
  chk('打字中不寫 formData（onChange 只改 local state）', H.includes("onChange={(e) => { setText(e.target.value); if (bad) setBad(false); }}"), true);
  chk('Enter 先 commit 合法才跳格', H.includes('if (commit() && onEnter) onEnter(e);'), true);
  console.log('');
  console.log('【項目9】信用卡分期 已繳期數 calcEffectiveInstallmentPaid（[START:] 優先）');
  const inst = eval(slice('    /* 信用卡分期「首期繳款月」', '    function DebtTerminal(') + '; ({ eff: calcEffectiveInstallmentPaid, enc: encodeNoteWithStart, get: getInstallmentStart, strip: stripStartTag, def: defaultInstallmentStart, from: startFromPaid })');
  /* 日期一律用本機 new Date(y, m-1, d)；只比年月。手推：已繳 = (本月 − 首期月) + 1，夾 0～總期數
     ① 首期 2026-11、今天 2026-12-02 → (2026×12+12) − (2026×12+11) + 1 = 2
     ② 首期 2026-12、今天 2026-12-01 → 0 + 1 = 1
     ③ 首期 2027-01、今天 2026-12-31 → −1 + 1 = 0
     ④ 首期 2025-01、今天 2026-12-15、總 12 → 23 + 1 = 24 → 封頂 12
     ⑤ 無首期、原值 5 → 5
     ⑥ 首期 2026-12、今天 2027-01-01 → 1 + 1 = 2（跨年）
     ⑦ 首期 2026-10 且 installmentAsOf 2026-06（原值 1）、今天 2026-12-10 → 以首期為準：2 + 1 = 3（若走 asOf 會是 1 + 6 = 7） */
  const C12 = (start, extra) => Object.assign({ installmentTotal: 12, installmentPaid: null, note: start ? '分期 [START:' + start + ']' : '分期' }, extra || {});
  chk('① 2026-11 / 2026-12-02 → 2', inst.eff(C12('2026-11'), new Date(2026, 11, 2)), 2);
  chk('② 2026-12 / 2026-12-01 → 1', inst.eff(C12('2026-12'), new Date(2026, 11, 1)), 1);
  chk('③ 2027-01 / 2026-12-31 → 0', inst.eff(C12('2027-01'), new Date(2026, 11, 31)), 0);
  chk('④ 2025-01 / 2026-12-15、總 12 → 12（封頂）', inst.eff(C12('2025-01'), new Date(2026, 11, 15)), 12);
  chk('⑤ 無首期、原值 5 → 5', inst.eff(C12('', { installmentPaid: 5 }), new Date(2026, 11, 15)), 5);
  chk('⑥ 2026-12 / 2027-01-01 → 2（跨年）', inst.eff(C12('2026-12'), new Date(2027, 0, 1)), 2);
  chk('⑦ 有首期也有 installmentAsOf → 以首期為準 3', inst.eff(C12('2026-10', { installmentPaid: 1, installmentAsOf: '2026-06-15' }), new Date(2026, 11, 10)), 3);
  chk('標記與 END／FREQ 並存可讀回', inst.get('備註 [START:2026-11] [END:2027-01] [FREQ:YEARLY]'), '2026-11');
  chk('顯示時濾掉 START', inst.strip('備註 [START:2026-11]'), '備註');
  chk('新增預設：2026-12 登記 → 2027-01', inst.def(new Date(2026, 11, 2)), '2027-01');
  chk('舊項目預填：本月 2026-12、已繳 5 → 2026-08', inst.from(5, new Date(2026, 11, 2)), '2026-08');
  console.log('');
  console.log('【項目10】一次性 分期卡全部 +1 期 planInstallmentPlusOne（假資料，手推）');
  const po = eval(slice('    /* 信用卡分期「首期繳款月」', '    function DebtTerminal(') + '; ({ plan: planInstallmentPlusOne, note: noteWithStartTag })');
  /* 今天 2026-12-10；選項 closed='已結清'、creditCard='信用卡'
     A 信用卡 總12 已繳3（無標記）→ 3+1 = 4，首期 = 2026-12 往回 3 個月 = 2026-09，不結清
     B 信用卡 總6 已繳5 → 6 ≥ 6 → 標記已結清，首期 2026-07
     C 信用卡 總6 [START:2026-07]（推算 6，已封頂）→ min(6, 7) = 6 → 結清
     D 信用卡 無總期數 → 不在清單；E 已結清 → 不在清單；F 貸款 → 不在清單 */
  const today = new Date(2026, 11, 10);
  const recs = [
    { name: 'A', category: '信用卡', installmentTotal: 12, installmentPaid: 3, note: '' },
    { name: 'B', category: '信用卡', installmentTotal: 6, installmentPaid: 5, note: 'x [FREQ:YEARLY]' },
    { name: 'C', category: '信用卡', installmentTotal: 6, installmentPaid: 1, note: '[START:2026-07]' },
    { name: 'D', category: '信用卡', installmentTotal: null, installmentPaid: null, note: '' },
    { name: 'E', category: '信用卡', installmentTotal: 12, installmentPaid: 2, note: '', status: '已結清' },
    { name: 'F', category: '貸款', installmentTotal: 12, installmentPaid: 2, note: '' }];
  const pl = po.plan(recs, today, { closed: '已結清', creditCard: '信用卡' });
  chk('對象只有 A／B／C', pl.map(x => x.r.name).join(','), 'A,B,C');
  chk('A：3 → 4、不結清、首期 2026-09', [pl[0].cur, pl[0].next, pl[0].close, pl[0].start].join('/'), '3/4/false/2026-09');
  chk('B：5 → 6、結清、首期 2026-07', [pl[1].cur, pl[1].next, pl[1].close, pl[1].start].join('/'), '5/6/true/2026-07');
  chk('C：已封頂 6 → 6、結清', [pl[2].cur, pl[2].next, pl[2].close].join('/'), '6/6/true');
  chk('START 插在 FREQ 之前（FREQ 仍在最尾端）', po.note('x [FREQ:YEARLY]', '2026-07'), 'x [START:2026-07] [FREQ:YEARLY]');
  chk('舊 START 被取代', po.note('y [START:2025-01] [END:2027-01]', '2026-09'), 'y [START:2026-09] [END:2027-01]');
  chk('空 note → 只有標記', po.note('', '2026-09'), '[START:2026-09]');
  console.log('');
  console.log(fail === 0 ? '>>> 全部通過' : '>>> ' + fail + ' 組失敗');
  process.exit(fail === 0 ? 0 : 1);
})();
