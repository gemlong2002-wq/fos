/* ============================================================
   verify-shares — 持股張數 → 自動市值 computeShareValues 驗收斷言（2026-12-22）
   全部是整數示範值（非真實部位）。1 張 = 1000 股，可小數；張數空白＝手動模式（回 null）。
   手算：
     0050  12 張 × 180.5 = 12 × 1000 × 180.5 = 2,166,000
     00733 30.5 張 × 52.3 = 30.5 × 1000 × 52.3 = 1,595,150
     00675L 3 張 × 85.2 = 255,600；00631L 2.25 張 × 120 = 270,000；其他 100,000 → P1 = 625,600
   ============================================================ */
const fs = require('fs'), path = require('path');
const H = fs.readFileSync(process.argv[2] ? path.resolve(process.cwd(), process.argv[2]) : path.resolve(__dirname, '..', 'index.html'), 'utf8');
let fail = 0, count = 0;
const chk = (n, a, e) => { count++; const ok = JSON.stringify(a) === JSON.stringify(e); if (!ok) fail++; console.log('   ', n.padEnd(34), '預期', JSON.stringify(e).padStart(16), '實際', JSON.stringify(a).padStart(16), ok ? '✓' : '✗'); };
const from = H.indexOf('    const SHARE_KEYS'), to = H.indexOf('    const ExprNumberInput');
if (from < 0 || to < 0) { console.log('找不到 computeShareValues'); process.exit(1); }
const M = eval(H.slice(from, to) + '; ({ computeShareValues, SHARE_KEYS })');
const PX = { price0050: '180.5', price00733: '52.3', price00675L: '85.2', price00631L: '120' };

console.log('【基本換算】');
const r = M.computeShareValues({ s0050: '12', s00733: '30.5', s00675L: '3', s00631L: '2.25', p1Other: '100000' }, PX);
chk('0050 市值', r.c0050, 2166000);
chk('00733 市值', r.c00733, 1595150);
chk('P1 總市值', r.p1Total, 625600);
chk('無缺漏', r.missing, []);

console.log('【手動模式】');
const e = M.computeShareValues({ s0050: '', s00733: '  ', s00675L: '', s00631L: '', p1Other: '' }, PX);
chk('全空 → 三欄皆 null', [e.c0050, e.c00733, e.p1Total], [null, null, null]);
chk('只填 0050', M.computeShareValues({ s0050: '1' }, PX).c00733, null);
chk('P1 只填其他金額', M.computeShareValues({ p1Other: '50000' }, PX).p1Total, 50000);
chk('P1 只填 00675L', M.computeShareValues({ s00675L: '1' }, PX).p1Total, 85200);

console.log('【缺現價／格式錯誤】');
const m = M.computeShareValues({ s0050: '5', s00675L: '1', p1Other: '10' }, { price0050: '', price00675L: '0' });
chk('缺 0050 現價 → null', m.c0050, null);
chk('缺 00675L 現價 → P1 null', m.p1Total, null);
chk('缺漏清單', m.missing, ['0050 現價', '00675L 現價']);
chk('負數張數視為格式錯誤', M.computeShareValues({ s00733: '-1' }, PX).missing, ['00733 張數格式錯誤']);
chk('0 張 → 市值 0', M.computeShareValues({ s0050: '0' }, PX).c0050, 0);
chk('零股 0.123 張', M.computeShareValues({ s0050: '0.123' }, PX).c0050, 22202);

console.log('【設定】');
chk('localStorage key', Object.values(M.SHARE_KEYS), ['fos_shares_0050', 'fos_shares_00733', 'fos_shares_00675L', 'fos_shares_00631L', 'fos_p1_other']);
chk('不更新 FORM_EDITED_AT_KEY（自動重算區塊內）', /持股張數 → 自動市值（2026-12-22）[\s\S]{0,2000}?FORM_EDITED_AT_KEY, String/.test(H.slice(H.indexOf('刻意不更新 FORM_EDITED_AT_KEY'), H.indexOf('刻意不更新 FORM_EDITED_AT_KEY') + 1500)), false);

console.log(`\n斷言 ${count} 條，失敗 ${fail} 條`);
console.log(fail ? '>>> 有失敗' : '>>> 全部通過');
process.exit(fail ? 1 : 0);
