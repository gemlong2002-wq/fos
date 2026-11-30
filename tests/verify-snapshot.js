/* ============================================================
   verify-snapshot — v15.3 每日快照 buildDailySnapshot（後端 saveDailySnapshot）
   28 個 key 的清單與順序、型別、未實作欄位、缺值不傳、送出時機（靜態）。
   全部為合成假資料（非真實部位），預期值手推。
   ============================================================ */
const fs = require('fs');
const path = require('path');
const TARGET = process.argv[2] ? path.resolve(process.cwd(), process.argv[2]) : path.resolve(__dirname, '..', 'index.html');
const H = fs.readFileSync(TARGET, 'utf8');
let fail = 0;
const chk = (n, a, e) => {
  const ok = String(a) === String(e);
  if (!ok) fail++;
  console.log('   ', n.padEnd(44), '預期', String(e).padStart(18), '實際', String(a).padStart(18), ok ? '✓' : '✗');
};
const near = (n, a, e, tol) => {
  const ok = typeof a === 'number' && Math.abs(a - e) <= tol;
  if (!ok) fail++;
  console.log('   ', n.padEnd(44), '預期', String(e).padStart(18), '實際', String(a).padStart(18), ok ? '✓' : '✗');
};
const grab = (from, to) => { const i = H.indexOf(from); if (i < 0) throw new Error('找不到 ' + from); return H.slice(i, H.indexOf(to, i + from.length)); };
const M = eval(grab('    const DAILY_SNAPSHOT_KEYS', '    // §4.3.3 MR < 130%')
  + '; ({ KEYS: DAILY_SNAPSHOT_KEYS, build: buildDailySnapshot })');

const SPEC = ['index', 'c', 'c0050', 'c00733', 'l', 'mr', 'light', 'fortress', 'qd', 'qdDelta',
  'p1', 'p1Target', 'deathBuffer', 'g160Index', 'g160Px675',
  'moat', 'reserve', 'lcmMonths',
  'usValue', 'usCost', 'usReturn', 'cryptoValue', 'cryptoCost', 'cryptoReturn',
  'ethBtc', 'engineSplit', 'allocation', 'appVersion'];

console.log('【清單】28 個 key 與順序');
chk('共 28 個', M.KEYS.length, 28);
chk('順序與工單一字不差', M.KEYS.join(','), SPEC.join(','));
chk('不含帳號／密碼／token 類欄位', M.KEYS.some(k => /token|pass|secret|account|id$/i.test(k)), false);

/* 假資料 F：C 6,000,000（0050 3,000,000／00733 3,000,000）、L 3,000,000 → MR 200.00、🔴（非回復帶）
   §4.9：30 日前 MR 215.5、clear → qdDelta = 200 − 215.5 = −15.5
   P1 600,000；p1Target = 3,000,000 ÷ 3 = 1,000,000；死線緩衝 = 600,000 − 3,000,000 × (1 − 260/280) = 385,714.2857 → 整數 385,714
   160 線：大盤 16,595.744 → 四捨五入 16,596；倍數 0.659574 × 00675L 現價 20 = 13.19148 → 13.19
   護城河 120,000；LCM 7.25 個月 → 小數 1 位 7.3
   美股現值 1,800,000.4 → 1,800,000；成本 '2000000' → 2,000,000；報酬 −0.1 → −10.00
   加密現值 1,400,000；成本 '2000000'；報酬 −0.3 → −30.00 */
const F = {
  index: 20000, C: 6000000, c0050: 3000000, c00733: 3000000, L: 3000000, mrRaw: 200,
  zone: 'RED', recoveryBand: false, quickDrop: { status: 'clear', prevMr: 215.5 },
  P1: 600000, p1Target: 1000000, deathBuffer: 600000 - 3000000 * (1 - 260 / 280),
  guarantee160: { status: 'ok', indexLevel: 16595.744, p1Mult: 0.659574 }, price675: '20',
  moat: 120000, lcmMonths: 7.25,
  usValue: 1800000.4, usCost: '2000000', cryptoValue: 1400000, cryptoCost: '2000000',
  engineSplit: { usReturn: -0.1, cryptoReturn: -0.3 }, engineSplitLabel: '美股 20%／加密 80%（加密落後）',
  ethBtc: 0.0312, allocation: '100% 償還質押本金', appVersion: '2026/01/01 00:00'
};
const s = M.build(F);

console.log('');
console.log('【完整 payload】假資料 F');
chk('key 全到齊且順序正確', Object.keys(s).join(','), SPEC.join(','));
chk('index', s.index, 20000);
chk('c／c0050／c00733／l', [s.c, s.c0050, s.c00733, s.l].join('/'), '6000000/3000000/3000000/3000000');
chk('mr 200', s.mr, 200);
chk('light 🔴', s.light, '🔴');
chk('fortress 未實作', s.fortress, '未實作');
chk('reserve 未實作', s.reserve, '未實作');
chk('qd 未觸發', s.qd, '未觸發');
chk('qdDelta −15.5（可為負）', s.qdDelta, -15.5);
chk('p1／p1Target', s.p1 + '/' + s.p1Target, '600000/1000000');
chk('deathBuffer 385,714（四捨五入到元）', s.deathBuffer, 385714);
chk('g160Index 16,596', s.g160Index, 16596);
chk('g160Px675 13.19', s.g160Px675, 13.19);
chk('moat', s.moat, 120000);
chk('lcmMonths 7.3', s.lcmMonths, 7.3);
chk('usValue 1,800,000', s.usValue, 1800000);
chk('usCost 2,000,000（數字）', s.usCost, 2000000);
chk('usReturn −10', s.usReturn, -10);
chk('cryptoValue／cryptoCost', s.cryptoValue + '/' + s.cryptoCost, '1400000/2000000');
chk('cryptoReturn −30', s.cryptoReturn, -30);
chk('ethBtc', s.ethBtc, 0.0312);
chk('engineSplit 文字', s.engineSplit, '美股 20%／加密 80%（加密落後）');
chk('allocation 文字', s.allocation, '100% 償還質押本金');
chk('appVersion', s.appVersion, '2026/01/01 00:00');
const strKeys = ['light', 'fortress', 'qd', 'reserve', 'engineSplit', 'allocation', 'appVersion'];
chk('型別：文字欄全為 string', strKeys.every(k => typeof s[k] === 'string'), true);
chk('型別：其餘 21 欄全為 number', SPEC.filter(k => !strKeys.includes(k)).every(k => typeof s[k] === 'number' && Number.isFinite(s[k])), true);

console.log('');
console.log('【缺值不傳】');
const blank = M.build({ ...F, usCost: '', cryptoCost: '' });
chk('成本空白：無 usCost', 'usCost' in blank, false);
chk('成本空白：無 usReturn', 'usReturn' in blank, false);
chk('成本空白：無 cryptoCost／cryptoReturn', ('cryptoCost' in blank) + '/' + ('cryptoReturn' in blank), 'false/false');
const unk = M.build({ ...F, quickDrop: { status: 'unknown', prevMr: null }, index: null, price675: '' });
chk('§4.9 無法判定', unk.qd, '無法判定');
chk('無法判定：無 qdDelta', 'qdDelta' in unk, false);
chk('沒抓到指數：無 index', 'index' in unk, false);
chk('ETH／BTC 價格缺（比值 0）：無 ethBtc', 'ethBtc' in M.build({ ...F, ethBtc: 0 }), false);
chk('無 00675L 現價：無 g160Px675', 'g160Px675' in unk, false);
chk('觸發', M.build({ ...F, quickDrop: { status: 'active', prevMr: 240 } }).qd, '觸發');
chk('回復帶', M.build({ ...F, mrRaw: 270, recoveryBand: true }).light, '回復帶');
chk('🟢／🟡', M.build({ ...F, zone: 'GREEN' }).light + M.build({ ...F, zone: 'YELLOW' }).light, '🟢🟡');
chk('剩下的 key 仍維持規定順序', Object.keys(unk).every((k, i, a) => i === 0 || SPEC.indexOf(a[i - 1]) < SPEC.indexOf(k)), true);

console.log('');
console.log('【送出時機（靜態）】');
chk('A 存檔成功後送', /setTerminalMsg\('>> DONE\.'\); sendDailySnapshot\(\);/.test(H), true);
chk('INJECT A + B 成功後送', /setTerminalMsg\('>> A \+ B INJECTED\.'\);\s*sendDailySnapshot\(\);/.test(H), true);
chk('快取顯示／寫入鎖定時不送', /const sendDailySnapshot = \(\) => \{\s*if \(writeLocked\) return;/.test(H), true);
chk('不 await（Promise 鏈＋warn）', /gasAPI\('saveDailySnapshot', snap\)\s*\.then[\s\S]{0,200}\.catch\(err => console\.warn/.test(H), true);
chk('快照文字一律中文（不隨語言）', H.includes('engineSplitLabel: engineSplitLabelZh,') && H.includes('allocation: allocLabelZh,'), true);
chk('中文版用 zhOnly 產生', H.includes('const engineSplitLabelZh = mkEngineSplitLabel(zhOnly);') && H.includes('const allocLabelZh = mkAllocLabel(zhOnly, engineSplitLabelZh);'), true);
chk('不在讀取重試白名單', /'getHistoryData', 'getHistoryDataB', 'getCryptoMatrix', 'getCashMoat', 'getLoanRecords'/.test(H) && !/saveDailySnapshot'[^\n]*'getLoanRecords|'getLoanRecords'[^\n]*saveDailySnapshot/.test(H), true);

console.log('');
console.log(fail === 0 ? '>>> 全部通過' : '>>> ' + fail + ' 組失敗');
process.exit(fail === 0 ? 0 : 1);
