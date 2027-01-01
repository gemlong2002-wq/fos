/* ============================================================
   verify-render — 整頁開機煙霧測試（2026-12-22）
   目的：其他 verify-* 只驗算純函式；這支在真瀏覽器把 index.html 整頁打開，
   擋下「公式都對但畫面白掉／元件一渲染就崩潰」的改動。
   做法：
   - 所有對外請求全部攔截：CDN 函式庫改由 tests/node_modules 提供，
     三個 GAS 後端、Binance 一律回假資料；任何未列名的對外請求直接中止。
     → 不會碰到任何真實後端，也不會送出任何寫入。
   - 假資料全是整數示範值，非真實部位。
   - 流程：開頁 → 解鎖遮罩輸入假密碼 → 三個分頁都切一遍 →
     ASSET 展開每月損益、點柱子切到每日熱力圖、按部位明細開月份明細 → 檢查沒有未攔截例外、沒有 React 錯誤、畫面有內容。
   本機執行若無 Playwright 瀏覽器，可設 PW_CHROMIUM_PATH 指向既有 chromium。
   ============================================================ */
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const TARGET = process.argv[2] ? path.resolve(process.cwd(), process.argv[2]) : path.resolve(__dirname, '..', 'index.html');
const HTML = fs.readFileSync(TARGET, 'utf8');
const NM = path.resolve(__dirname, 'node_modules');
const LIBS = [
  [/react\/18\.2\.0\/umd\/react\.production\.min\.js/, 'react/umd/react.production.min.js'],
  [/react-dom\/18\.2\.0\/umd\/react-dom\.production\.min\.js/, 'react-dom/umd/react-dom.production.min.js'],
  [/babel-standalone\/[\d.]+\/babel\.min\.js/, '@babel/standalone/babel.min.js'],
  [/Chart\.js\/[\d.]+\/chart\.umd\.min\.js/, 'chart.js/dist/chart.umd.js']
];
const ORIGIN = 'https://fos.render.test/';

// ---------- 假資料 ----------
const assetRows = [];
{
  let tw = 3000000, us = 1000000, cr = 300000;
  for (let y = 2025, m = 1; y < 2027; ) {
    tw += 60000 * ((m % 3) - 1); us += 40000 * ((m % 4) - 1.5); cr += 10000 * ((m % 2) ? 1 : -1);
    const mm = String(m).padStart(2, '0');
    assetRows.push({ _rowIndex: assetRows.length + 2, 日期: `${y}/${mm}/25`, 台股: tw, 美股: us, 加密貨幣: cr, 總資產: tw + us + cr, 備註: '' });
    m++; if (m > 12) { m = 1; y++; }
  }
}
const fosMock = (action) => {
  switch (action) {
    case 'getHistoryData': return { success: true, data: [] };
    case 'getHistoryDataB': return { success: true, data: {} };
    default: return { success: false };
  }
};
const amberMock = (action) => (action === 'getDashboardData' ? assetRows : { status: 'mock-none' });
const debtMock = (action) => (action === 'getLoanRecords' ? { success: true, data: [] } : { success: false });

const json = (route, obj) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(obj) });
const gasId = (name) => { const m = HTML.match(new RegExp(name + "\\s*=\\s*['\"]https://script\\.google\\.com/macros/s/([^/]+)/exec")); return m ? m[1] : null; };
const ID = { fos: gasId('GAS_URL_FOS'), debt: gasId('GAS_URL_DEBT'), amber: gasId('API_GATEWAY_AMBER') };

const installRoutes = async (page, mocks, calls, blocked) => {
    await page.route('**/*', async (route) => {
      const req = route.request(), url = req.url();
      if (url === ORIGIN || url === ORIGIN + 'index.html') return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: HTML });
      if (url.startsWith(ORIGIN)) {                                        // manifest、icons 等同站資源：直接讀 repo 檔案
        const f = path.resolve(__dirname, '..', decodeURIComponent(new URL(url).pathname.slice(1)));
        if (f.startsWith(path.resolve(__dirname, '..')) && fs.existsSync(f) && fs.statSync(f).isFile()) return route.fulfill({ status: 200, body: fs.readFileSync(f) });
        return route.fulfill({ status: 404, body: '' });
      }
      if (/babel-standalone/.test(url)) babelHits++;
      for (const [re, file] of LIBS) if (re.test(url)) return route.fulfill({ status: 200, contentType: 'text/javascript', body: fs.readFileSync(path.join(NM, file)) });
      if (/cdn\.tailwindcss\.com/.test(url)) return route.fulfill({ status: 200, contentType: 'text/javascript', body: 'window.tailwind = window.tailwind || {};' });
      if (/fonts\.(googleapis|gstatic)\.com/.test(url)) return route.fulfill({ status: 200, contentType: 'text/css', body: '' });
      if (/api\.binance\.us/.test(url)) return json(route, { symbol: 'X', price: '50000', priceChangePercent: '0' });
      if (/script\.google(usercontent)?\.com/.test(url)) {
        const q = new URL(url).searchParams.get('action');
        if (calls && q) calls.push({ action: 'GET:' + q });
        if (q === 'usQuotes') return json(route, { success: true, quotes: { TSLA: 250.5, QLD: 95.25, SPCX: 33.333 }, sources: {}, time: '2026-12-22 05:00' });
        if (q === 'etfQuotes') return json(route, { success: true, date: '20261222', quotes: { '0050': 180.5, '00733': 52.3, '00675L': 85.2, '00631L': 120 }, sources: {} });
        if (q) return json(route, { success: false });                       // ?action=marketIndex 等
        let body = {}; try { body = JSON.parse(req.postData() || '{}'); } catch (e) {}
        const action = body.action;
        if (calls && action) calls.push({ action, args: body.args, payload: body.payload, body });
        if (url.includes(ID.amber)) return json(route, mocks.amber(action));
        if (url.includes(ID.debt)) return json(route, debtMock(action));
        if (url.includes(ID.fos)) return json(route, mocks.fos(action));
        return json(route, { success: false });
      }
      blocked.push(url); return route.abort();
    });
};

let fail = 0, count = 0, babelHits = 0;   // babelHits：瀏覽器有沒有去下載 Babel（有預先編譯檔就不該下載）
const chk = (n, ok, detail) => { count++; if (!ok) fail++; console.log('   ', n.padEnd(36), ok ? '✓' : '✗ ' + (detail || '')); };

(async () => {
  console.log('【加到主畫面（PWA）】');
  {
    const root = path.resolve(__dirname, '..');
    let man = null; try { man = JSON.parse(fs.readFileSync(path.join(root, 'manifest.webmanifest'), 'utf8')); } catch (e) {}
    chk('manifest 可解析且為 standalone', !!man && man.display === 'standalone');
    chk('manifest 圖示檔都存在', !!man && (man.icons || []).length >= 2 && man.icons.every(i => fs.existsSync(path.join(root, i.src))));
    chk('index.html 已掛 manifest 與 iOS 圖示', /rel="manifest" href="manifest\.webmanifest"/.test(HTML) && /rel="apple-touch-icon" href="icons\/apple-touch-icon\.png"/.test(HTML) && fs.existsSync(path.join(root, 'icons/apple-touch-icon.png')));
  }
  console.log('【GAS 端點辨識】');
  chk('三個後端網址都找得到', ID.fos && ID.debt && ID.amber, JSON.stringify(ID));

  const browser = await chromium.launch(process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {});
  const errors = [], blocked = [];
  for (const vp of [{ name: '手機', width: 390, height: 844, touch: true }, { name: '電腦', width: 1280, height: 900, touch: false }]) {
    const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, hasTouch: vp.touch });
    const page = await ctx.newPage();
    page.on('pageerror', e => errors.push(`[${vp.name}] ${e.message}`));
    page.on('console', m => { if (m.type() === 'error' && /Minified React error|Uncaught|is not defined|Cannot read prop/.test(m.text())) errors.push(`[${vp.name}] console: ${m.text().slice(0, 200)}`); });
    await installRoutes(page, { fos: fosMock, amber: amberMock }, null, blocked);
    // 一般流程不測每日確認卡片：先標記今天略過，避免 CI 剛好在平日 14:00 後執行時跳卡片擋住畫面
    await page.addInitScript(() => { const d = new Date(); try { localStorage.setItem('fos_daily_confirm_skip', d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0')); } catch (e) {} });

    console.log(`【${vp.name} ${vp.width}px】`);
    await page.goto(ORIGIN, { waitUntil: 'domcontentloaded' });
    const pw = page.locator('input[type="password"]').first();
    await pw.waitFor({ timeout: 30000 }).catch(() => {});
    chk('解鎖畫面出現', await pw.count() > 0, '找不到密碼輸入框');
    if (await pw.count() > 0) { await pw.fill('render-test'); await pw.press('Enter'); }
    await page.waitForSelector('[data-pnl-card]', { timeout: 30000 }).catch(() => {});
    chk('解鎖後進入主畫面（每月損益卡存在）', await page.locator('[data-pnl-card]').count() > 0);

    for (const tab of ['FOS', '債務', '總資產']) {
      const b = page.locator('button', { hasText: tab }).first();
      if (await b.count()) { await b.click().catch(() => {}); await page.waitForTimeout(600); }
    }
    const textLen = await page.evaluate(() => (document.getElementById('root') || document.body).innerText.length);
    chk('三個分頁切換後畫面仍有內容', textLen > 500, 'innerText ' + textLen);

    // 持股股數 → 自動市值（FOS BOSS 頁 A 輸入）
    const fosTab = page.locator('button', { hasText: 'FOS' }).first();
    if (await fosTab.count()) { await fosTab.click().catch(() => {}); await page.waitForTimeout(500); }
    const s0050 = page.locator('input[name="s0050"]').first();
    if (await s0050.count()) {
      await s0050.fill('10000'); await page.waitForTimeout(600);
      const txt = await page.locator('[data-share-auto="0050"]').first().innerText().catch(() => '');
      chk('0050 填 10000 股 → 自動市值 1,805,000', /1,805,000/.test(txt), JSON.stringify(txt.slice(0, 60)));
      await s0050.fill(''); await page.waitForTimeout(300);
      chk('清空股數 → 回到手動市值輸入', await page.locator('input[name="c0050"]').count() > 0);
    } else chk('找得到 0050 股數輸入框', false);
    // B 帳戶：美股股數、加密枚數
    const bTab = page.locator('button', { hasText: /^B$/ }).first();
    if (await bTab.count()) {
      await bTab.click().catch(() => {}); await page.waitForTimeout(400);
      const qT = page.locator('input[name="qTsla"]').first();
      if (await qT.count()) {
        await qT.fill('10'); await page.locator('input[name="qBtc"]').fill('0.1'); await page.waitForTimeout(800);
        const tTxt = await page.locator('[data-share-auto="tsla"]').first().innerText().catch(() => '');
        chk('TSLA 10 股 → US$ 2,505', /2,505/.test(tTxt), JSON.stringify(tTxt.slice(0, 50)));
        const cTxt = await page.locator('[data-share-auto="crypto"]').first().innerText().catch(() => '');
        chk('BTC 0.1 枚 → 自動算出台幣', /NT\$\s?[\d,]+/.test(cTxt), JSON.stringify(cTxt.slice(0, 50)));
        await qT.fill(''); await page.locator('input[name="qBtc"]').fill(''); await page.waitForTimeout(300);
        chk('清空數量 → 回到手動金額', await page.locator('input[name="tsla"]').count() > 0 && await page.locator('input[name="crypto"]').count() > 0);
      } else chk('找得到 TSLA 股數輸入框', false);
      const aTab = page.locator('button', { hasText: /^A$/ }).first(); if (await aTab.count()) await aTab.click().catch(() => {});
    }
    const assetTab = page.locator('button', { hasText: '總資產' }).first();
    if (await assetTab.count()) { await assetTab.click().catch(() => {}); await page.waitForTimeout(500); }

    const toggle = page.locator('[data-pnl-card] button', { hasText: '▼' }).first();
    if (await toggle.count()) { await toggle.click(); await page.waitForTimeout(800); }
    const bars = page.locator('[data-pnl-chart] .cursor-pointer');
    chk('每月損益柱狀圖有渲染', await bars.count() >= 12, 'bars ' + await bars.count());
    if (await bars.count()) {
      const bar = bars.nth(5);
      await page.waitForTimeout(900);                                  // 等柱子長出動畫結束
      if (vp.touch) {
        // 手機：第一下顯示數字、第二下開明細。用事件派送測邏輯，避免頁面其他區塊載入造成版面位移而點到隔壁柱子
        const touchTap = async () => { await bar.dispatchEvent('pointerdown', { pointerType: 'touch', bubbles: true }); await bar.dispatchEvent('click', { bubbles: true }); };
        await touchTap();
        await page.waitForSelector('[data-pnl-tip]', { timeout: 5000 }).catch(() => {});
        chk('手機第一下顯示數字標籤', await page.locator('[data-pnl-tip]').count() > 0);
        await touchTap();
      } else { await bar.click(); }
      // 2027-01-01 併卡：點柱子切到「日」檢視（該月熱力圖），再按「部位明細」開月份明細
      await page.waitForSelector('[data-daily-month-pnl]', { timeout: 5000 }).catch(() => {});
      chk('點柱子切到該月每日熱力圖', await page.locator('[data-daily-month-pnl]').count() > 0);
      const detailBtn = page.locator('[data-daily-detail]').first();
      if (await detailBtn.count()) await detailBtn.click().catch(() => {});
      await page.waitForSelector('[data-pnl-detail]', { timeout: 5000 }).catch(() => {});
      chk('按部位明細開啟月份明細', await page.locator('[data-pnl-detail]').count() > 0);
      await page.keyboard.press('Escape'); await page.waitForTimeout(300);
    }
    // 2027-01-01 年度成績單：展開後有內容或「沒有紀錄」提示，且不報錯
    const annualToggle = page.locator('[data-annual-card] button', { hasText: '▼' }).first();
    chk('年度成績單卡存在', await annualToggle.count() > 0);
    if (await annualToggle.count()) {
      await annualToggle.click().catch(() => {}); await page.waitForTimeout(800);
      const txt = await page.locator('[data-annual-card]').innerText().catch(() => '');
      chk('年度成績單展開有內容', /總成績|沒有紀錄/.test(txt));
    }
    await ctx.close();
  }

  /* 每日確認卡片（2026-12-22）：時鐘固定在台北時間週二 14:30，股數預先存在本機。
     ① 今天沒紀錄 → 卡片①按確定 INJECT A+B → 卡片②按確定寫一筆 ASSET
     ② ASSET 今天已有紀錄 → 不跳卡片、不寫 */
  const runAuto = async (label, rows) => {
    const calls = [];
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'Asia/Taipei' });
    const page = await ctx.newPage();
    page.on('pageerror', e => errors.push(`[自動記錄${label}] ${e.message}`));
    await page.clock.setFixedTime(new Date('2026-12-22T14:30:00+08:00'));
    await page.addInitScript(() => { try {
      localStorage.setItem('fos_qty_0050', '1000'); localStorage.setItem('fos_qty_tsla', '10'); localStorage.setItem('fos_qty_btc', '0.1');
      localStorage.setItem('fos_usdRate', '32');
    } catch (e) {} });
    const fosM = (a) => (/^save/.test(a) ? { success: true } : fosMock(a));
    const amberM = (a) => (a === 'getDashboardData' ? rows : a === 'addEntry' ? { status: 'success', newRowIndex: 999 } : { status: 'mock-none' });
    await installRoutes(page, { fos: fosM, amber: amberM }, calls, blocked);
    await page.goto(ORIGIN, { waitUntil: 'domcontentloaded' });
    if (process.env.SHOT_CSS) await page.addStyleTag({ content: fs.readFileSync(process.env.SHOT_CSS, 'utf8') }).catch(() => {});   // 本機截圖用：補上 Tailwind 樣式
    const pw = page.locator('input[type="password"]').first();
    await pw.waitFor({ timeout: 30000 }).catch(() => {});
    if (await pw.count() > 0) { await pw.fill('render-test'); await pw.press('Enter'); }
    await page.waitForSelector('[data-pnl-card]', { timeout: 30000 }).catch(() => {});
    const seen = { inject: false, commitBeforeOk: false, commit: false };
    if (rows === assetRows) {
      await page.waitForSelector('[data-daily-confirm="inject"]', { timeout: 25000 }).catch(() => {});
      seen.inject = await page.locator('[data-daily-confirm="inject"]').count() > 0;
      seen.commitBeforeOk = calls.some(c => c.action === 'saveFOSData' || c.action === 'addEntry');
      const ok1 = page.locator('[data-daily-confirm="inject"] [data-daily-ok]');
      await page.waitForFunction(() => { const b = document.querySelector('[data-daily-confirm="inject"] [data-daily-ok]'); return b && !b.disabled; }, null, { timeout: 15000 }).catch(() => {});
      // 卡片裡改 0050 股數 1000 → 2000，市值應即時變 361,000，之後寫入也用新值
      const q0050 = page.locator('[data-daily-confirm="inject"] [data-daily-qty="s0050"]');
      seen.qtyEditable = await q0050.count() > 0;
      if (seen.qtyEditable) { await q0050.fill('2000'); await page.waitForTimeout(800); }
      seen.cardText = await page.locator('[data-daily-confirm="inject"]').innerText().catch(() => '');
      await page.waitForFunction(() => { const b = document.querySelector('[data-daily-confirm="inject"] [data-daily-ok]'); return b && !b.disabled; }, null, { timeout: 15000 }).catch(() => {});
      if (process.env.SHOT_DIR) await page.screenshot({ path: path.join(process.env.SHOT_DIR, 'daily-1.png') }).catch(() => {});
      if (process.env.DEBUG_DAILY) console.log('DEBUG btn', await page.evaluate(() => { const b = document.querySelector('[data-daily-confirm="inject"] [data-daily-ok]'); const l = document.querySelector('[data-daily-loading]'); return { disabled: b && b.disabled, text: b && b.innerText, loading: l && l.innerText }; }));
      if (await ok1.count()) await ok1.click().catch(() => {});
      await page.waitForSelector('[data-daily-confirm="commit"]', { timeout: 15000 }).catch(() => {});
      seen.commit = await page.locator('[data-daily-confirm="commit"]').count() > 0;
      seen.addBeforeCommitOk = calls.some(c => c.action === 'addEntry');
      const ok2 = page.locator('[data-daily-confirm="commit"] [data-daily-ok]');
      if (process.env.SHOT_DIR) await page.screenshot({ path: path.join(process.env.SHOT_DIR, 'daily-2.png') }).catch(() => {});
      if (await ok2.count()) await ok2.click().catch(() => {});
      await page.waitForSelector('[data-auto-record]', { state: 'attached', timeout: 15000 }).catch(() => {});
    } else {
      await page.waitForTimeout(12000);
      seen.inject = await page.locator('[data-daily-confirm]').count() > 0;
    }
    const msg = await page.locator('[data-auto-record]').first().textContent().catch(() => null);
    const cardsLeft = await page.locator('[data-daily-confirm]').count();
    await ctx.close();
    return { calls, msg, seen, cardsLeft };
  };
  console.log('【每日確認卡片】');
  {
    const r = await runAuto('①', assetRows);
    const add = r.calls.filter(c => c.action === 'addEntry');
    const p = add[0] && (add[0].payload || (add[0].args && add[0].args[0]) || add[0].body) || {};
    chk('平日 14:30 跳出卡片①（未按前不寫入）', r.seen.inject && !r.seen.commitBeforeOk);
    chk('按確定 → INJECT A+B → 跳卡片②（未按前不寫 ASSET）', r.calls.some(c => c.action === 'saveFOSData') && r.calls.some(c => c.action === 'saveFOSDataB') && r.seen.commit && !r.seen.addBeforeCommitOk, r.calls.map(c => c.action).join(','));
    chk('按確定 → 寫入 ASSET 一筆（僅一筆）', add.length === 1, 'addEntry ×' + add.length);
    chk('卡片①可改股數，市值即時重算', r.seen.qtyEditable && /361,000/.test(r.seen.cardText || ''), JSON.stringify((r.seen.cardText || '').slice(0, 80)));
    chk('寫入內容：日期今天、台股用改後股數 361,000', String(JSON.stringify(p)).includes('20261222') && String(JSON.stringify(p)).includes('361000'), JSON.stringify(p).slice(0, 160));
    chk('完成後卡片關閉、顯示「已記錄」', r.cardsLeft === 0 && /已記錄/.test(r.msg || ''), JSON.stringify(r.msg) + ' cards ' + r.cardsLeft);
    const rows2 = assetRows.concat([{ _rowIndex: 900, 日期: '2026/12/22', 台股: 1, 美股: 1, 加密貨幣: 1, 總資產: 3, 備註: '' }]);
    const r2 = await runAuto('②', rows2);
    chk('ASSET 今天已有紀錄 → 不跳卡片、不寫入', !r2.seen.inject && !r2.calls.some(c => c.action === 'addEntry' || c.action === 'saveFOSData'), r2.calls.map(c => c.action).join(','));
  }
  /* ③ 收盤後自動重抓（2026-12-22 巡檢）：早上 10:00 打開 → 不跳卡片；App 留著到 14:05 回到畫面 → 重抓報價、跳卡片① */
  {
    const calls = [];
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'Asia/Taipei' });
    const page = await ctx.newPage();
    page.on('pageerror', e => errors.push(`[收盤重抓] ${e.message}`));
    await page.clock.setFixedTime(new Date('2026-12-22T10:00:00+08:00'));
    await page.addInitScript(() => { try { localStorage.setItem('fos_qty_0050', '1000'); localStorage.setItem('fos_qty_tsla', '10'); localStorage.setItem('fos_qty_btc', '0.1'); localStorage.setItem('fos_usdRate', '32'); } catch (e) {} });
    await installRoutes(page, { fos: (a) => (/^save/.test(a) ? { success: true } : fosMock(a)), amber: amberMock }, calls, blocked);
    await page.goto(ORIGIN, { waitUntil: 'domcontentloaded' });
    const pw = page.locator('input[type="password"]').first();
    await pw.waitFor({ timeout: 30000 }).catch(() => {});
    if (await pw.count() > 0) { await pw.fill('render-test'); await pw.press('Enter'); }
    await page.waitForSelector('[data-pnl-card]', { timeout: 30000 }).catch(() => {});
    await page.waitForTimeout(5000);
    const cardAt10 = await page.locator('[data-daily-confirm]').count();
    const etfBefore = calls.filter(c => c.action === 'GET:etfQuotes').length;
    const dashBefore = calls.filter(c => c.action === 'getDashboardData').length;
    await page.clock.setFixedTime(new Date('2026-12-22T14:05:00+08:00'));
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await page.waitForSelector('[data-daily-confirm="inject"]', { timeout: 20000 }).catch(() => {});
    const cardAt14 = await page.locator('[data-daily-confirm="inject"]').count();
    const etfAfter = calls.filter(c => c.action === 'GET:etfQuotes').length;
    const usAfter = calls.filter(c => c.action === 'GET:usQuotes').length;
    const dashAfter = calls.filter(c => c.action === 'getDashboardData').length;
    await ctx.close();
    chk('10:00 打開不跳卡片', cardAt10 === 0);
    chk('14:05 回到畫面 → 重抓台股、美股報價', etfAfter > etfBefore && usAfter >= 2, `etf ${etfBefore}→${etfAfter} us ${usAfter}`);
    chk('14:05 回到畫面 → 重讀 ASSET 判斷今天有無紀錄', dashAfter > dashBefore, `dash ${dashBefore}→${dashAfter}`);
    chk('重抓後跳出卡片①', cardAt14 === 1);
  }
  /* ③b 收盤後重抓失敗要能再試（2026-12-28：第一次失敗後當天不再重抓，報價卡在舊日期、卡片不跳） */
  {
    const calls = [];
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'Asia/Taipei' });
    const page = await ctx.newPage();
    page.on('pageerror', e => errors.push(`[重抓失敗再試] ${e.message}`));
    await page.clock.setFixedTime(new Date('2026-12-22T10:00:00+08:00'));
    await page.addInitScript(() => { try { localStorage.setItem('fos_qty_0050', '1000'); localStorage.setItem('fos_qty_tsla', '10'); localStorage.setItem('fos_qty_btc', '0.1'); localStorage.setItem('fos_usdRate', '32'); } catch (e) {} });
    await installRoutes(page, { fos: (a) => (/^save/.test(a) ? { success: true } : fosMock(a)), amber: amberMock }, calls, blocked);
    let mode = 'old', failed = 0;   // old：回上一個交易日的報價；fail：500；ok：照常（今天）
    await page.route(/action=etfQuotes/, (route) => {
      if (mode === 'fail') { failed++; return route.fulfill({ status: 500, body: 'err' }); }
      if (mode === 'old') return json(route, { success: true, date: '20261219', quotes: { '0050': 180.5, '00733': 52.3, '00675L': 85.2, '00631L': 120 }, sources: {} });
      return route.fallback();
    });
    await page.goto(ORIGIN, { waitUntil: 'domcontentloaded' });
    const pw = page.locator('input[type="password"]').first();
    await pw.waitFor({ timeout: 30000 }).catch(() => {});
    if (await pw.count() > 0) { await pw.fill('render-test'); await pw.press('Enter'); }
    await page.waitForSelector('[data-pnl-card]', { timeout: 30000 }).catch(() => {});
    await page.waitForTimeout(4000);
    mode = 'fail';
    await page.clock.setFixedTime(new Date('2026-12-22T14:05:00+08:00'));
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await page.waitForTimeout(3000);
    const cardAfterFail = await page.locator('[data-daily-confirm="inject"]').count();
    mode = 'ok';
    await page.clock.setFixedTime(new Date('2026-12-22T14:06:10+08:00'));
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await page.waitForSelector('[data-daily-confirm="inject"]', { timeout: 20000 }).catch(() => {});
    const cardAfterRetry = await page.locator('[data-daily-confirm="inject"]').count();
    await ctx.close();
    chk('收盤後重抓失敗 → 不跳卡片', failed >= 1 && cardAfterFail === 0, `failed ${failed} card ${cardAfterFail}`);
    chk('一分鐘後回到畫面 → 再試成功、跳出卡片①', cardAfterRetry === 1);
  }
  /* ④ 現金護城河關頁補送（2026-12-22）：輸入後 600ms 內關頁 → 用 sendBeacon 立刻送出最新值，且不重複送 */
  {
    const calls = [];
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await ctx.newPage();
    page.on('pageerror', e => errors.push(`[護城河補送] ${e.message}`));
    await page.addInitScript(() => { const d = new Date(); try { localStorage.setItem('fos_daily_confirm_skip', d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0')); } catch (e) {} });
    await installRoutes(page, { fos: (a) => (a === 'saveCashMoat' ? { success: true } : fosMock(a)), amber: amberMock }, calls, blocked);
    await page.goto(ORIGIN, { waitUntil: 'domcontentloaded' });
    const pw = page.locator('input[type="password"]').first();
    await pw.waitFor({ timeout: 30000 }).catch(() => {});
    if (await pw.count() > 0) { await pw.fill('render-test'); await pw.press('Enter'); }
    await page.waitForSelector('[data-pnl-card]', { timeout: 30000 }).catch(() => {});
    const fosTab = page.locator('button', { hasText: 'FOS' }).first();
    if (await fosTab.count()) { await fosTab.click().catch(() => {}); await page.waitForTimeout(800); }
    await page.waitForTimeout(3000);   // 等快取期寫入鎖解除
    // 現金護城河在彈窗裡：點 mini 卡打開
    const moatCard = page.locator('span:visible', { hasText: /^現金護城河$/ }).first();
    if (await moatCard.count()) { await moatCard.scrollIntoViewIfNeeded().catch(() => {}); await moatCard.click().catch(() => {}); await page.waitForTimeout(800); }
    const cash = page.locator('input[name="cash"]').first();
    let found = await cash.count() > 0, sent = [], early = 0;
    if (found) {
      await cash.fill('123456');
      await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
      await page.waitForTimeout(250);                       // 遠早於 600ms debounce：只有補送機制會在這時送出
      early = calls.filter(c => c.action === 'saveCashMoat').length;
      await page.waitForTimeout(1500);                      // 再等過 debounce：不得重複送
      sent = calls.filter(c => c.action === 'saveCashMoat');
    }
    await ctx.close();
    chk('找得到現金護城河輸入框', found);
    chk('輸入後立刻關頁 → 立即補送最新值且只送一次', early === 1 && sent.length === 1 && JSON.stringify(sent[0].args || []).startsWith('[123456'), JSON.stringify(sent.map(c => c.args)));
  }
  /* ⑦ 持股數量跨裝置同步（2026-12-23，借用 saveCashMoat 第三參數 months 存持股 JSON，後端不改）
       A 後端有值 → 空白瀏覽器自動帶入、改了會回存；B 後端只有 6、本機有 → 搬上後端；
       C 改現金護城河不會把持股洗成 6；D 切走再回來會重讀 getCashMoat */
  {
    const skip = () => { const d = new Date(); try { localStorage.setItem('fos_daily_confirm_skip', d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0')); } catch (e) {} };
    const moat = (months) => (a) => (a === 'getCashMoat' ? { success: true, cash: '50000', monthlyDebt: '120000', moatMonths: months } : a === 'saveCashMoat' ? { success: true } : fosMock(a));
    const H = (h) => JSON.stringify({ v: 1, h });
    const run = async (label, fosFn, initLocal) => {
      const calls = [];
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
      const page = await ctx.newPage();
      page.on('pageerror', e => errors.push(`[持股同步 ${label}] ${e.message}`));
      await page.addInitScript(skip);
      if (initLocal) await page.addInitScript((kv) => { if (!sessionStorage.getItem('__seeded')) { sessionStorage.setItem('__seeded', '1'); Object.entries(kv).forEach(([k, v]) => localStorage.setItem(k, v)); } }, initLocal);
      await installRoutes(page, { fos: fosFn, amber: amberMock }, calls, blocked);
      await page.goto(ORIGIN, { waitUntil: 'domcontentloaded' });
      const pw = page.locator('input[type="password"]').first();
      await pw.waitFor({ timeout: 30000 }).catch(() => {});
      if (await pw.count() > 0) { await pw.fill('render-test'); await pw.press('Enter'); }
      await page.waitForSelector('[data-pnl-card]', { timeout: 30000 }).catch(() => {});
      const fosTab = page.locator('button', { hasText: 'FOS' }).first();
      if (await fosTab.count()) { await fosTab.click().catch(() => {}); }
      await page.waitForTimeout(3000);
      return { calls, page, ctx };
    };
    const saves = (calls) => calls.filter(c => c.action === 'saveCashMoat');
    const field = (c) => { try { return JSON.parse(c.args[2]).h; } catch (e) { return null; } };
    // A：後端有值、這台瀏覽器全空
    {
      const { calls, page, ctx } = await run('A', moat(H({ fos_qty_0050: '15000', fos_qty_tsla: '100' })));
      const ls = await page.evaluate(() => ({ a: localStorage.getItem('fos_qty_0050'), t: localStorage.getItem('fos_qty_tsla') }));
      const inp = page.locator('input[name="s0050"]').first();
      const shown = (await inp.count()) ? await inp.inputValue() : null;
      chk('空白瀏覽器自動帶入後端股數', ls.a === '15000' && ls.t === '100' && shown === '15000', JSON.stringify({ ls, shown }));
      chk('單純讀回時不回寫後端', saves(calls).length === 0, String(saves(calls).length));
      if (await inp.count()) { await inp.fill('16000'); await page.waitForTimeout(1500); }
      const s = saves(calls), h = s[0] && field(s[0]);
      chk('改股數 → 整份回存、現金護城河值不變', s.length === 1 && h && h.fos_qty_0050 === '16000' && h.fos_qty_tsla === '100' && String(s[0].args[0]) === '50000' && String(s[0].args[1]) === '120000', JSON.stringify(s.map(c => c.args)));
      // D：切走再回來 → 重讀 getCashMoat
      const before = calls.filter(c => c.action === 'getCashMoat').length;
      await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' }); document.dispatchEvent(new Event('visibilitychange')); });
      await page.waitForTimeout(1500);
      chk('切走再回來 → 重讀護城河與持股', calls.filter(c => c.action === 'getCashMoat').length > before);
      await ctx.close();
    }
    // B：後端只有舊值 6、本機有（第一次搬家）
    {
      const { calls, ctx } = await run('B', moat('6'), { fos_qty_0050: '777', fos_qty_btc: '0.5' });
      const s = saves(calls), h = s[0] && field(s[0]);
      chk('後端沒有、本機有 → 搬上後端', s.length === 1 && h && h.fos_qty_0050 === '777' && h.fos_qty_btc === '0.5', JSON.stringify(s.map(c => c.args)));
      await ctx.close();
    }
    // C：改現金護城河 → 第三參數帶持股，不送 6
    {
      const { calls, page, ctx } = await run('C', moat(H({ fos_qty_0050: '15000' })));
      const moatCard = page.locator('span:visible', { hasText: /^現金護城河$/ }).first();
      if (await moatCard.count()) { await moatCard.scrollIntoViewIfNeeded().catch(() => {}); await moatCard.click().catch(() => {}); await page.waitForTimeout(800); }
      const cash = page.locator('input[name="cash"]').first();
      if (await cash.count()) { await cash.fill('60000'); await page.waitForTimeout(1500); }
      const s = saves(calls), h = s.length && field(s[s.length - 1]);
      chk('改現金護城河不會洗掉持股', s.length >= 1 && h && h.fos_qty_0050 === '15000' && String(s[s.length - 1].args[0]) === '60000', JSON.stringify(s.map(c => c.args)));
      await ctx.close();
    }
  }
  /* ⑤ ASSET 每日紀錄後的呈現（2026-12-22）：資料庫每年預設只列每月最後一筆、可切全部；軌跡圖改時間區間 */
  {
    const dense = [];
    for (let m = 1; m <= 12; m++) for (const d of [3, 12, 24]) { const t = 1000000 + m * 10000 + d; dense.push({ _rowIndex: dense.length + 2, 日期: `2026/${String(m).padStart(2, '0')}/${d}`, 台股: t, 美股: 0, 加密貨幣: 0, 總資產: t, 備註: '' }); }
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await ctx.newPage();
    page.on('pageerror', e => errors.push(`[資料庫呈現] ${e.message}`));
    await page.addInitScript(() => { const d = new Date(); try { localStorage.setItem('fos_daily_confirm_skip', d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0')); } catch (e) {} });
    await installRoutes(page, { fos: fosMock, amber: (a) => (a === 'getDashboardData' ? dense : { status: 'mock-none' }) }, null, blocked);
    await page.goto(ORIGIN, { waitUntil: 'domcontentloaded' });
    const pw = page.locator('input[type="password"]').first();
    await pw.waitFor({ timeout: 30000 }).catch(() => {});
    if (await pw.count() > 0) { await pw.fill('render-test'); await pw.press('Enter'); }
    await page.waitForSelector('[data-pnl-card]', { timeout: 30000 }).catch(() => {});
    await page.waitForTimeout(1500);
    const opts = await page.locator('select option').allInnerTexts().catch(() => []);
    const yearBtn = page.locator('button:visible', { hasText: /^2026/ }).first();
    if (await yearBtn.count()) { await yearBtn.click().catch(() => {}); await page.waitForTimeout(600); }
    const bar = page.locator('[data-archive-view]').first();
    const mode1 = await bar.getAttribute('data-archive-view').catch(() => null);
    const rows1 = await page.locator('[data-archive-view] + table tbody tr').count().catch(() => 0);
    const cnt = await page.locator('[data-month-count]').first().innerText().catch(() => '');
    await page.locator('[data-archive-view] button', { hasText: '全部' }).first().click().catch(() => {});
    await page.waitForTimeout(500);
    const mode2 = await page.locator('[data-archive-view]').first().getAttribute('data-archive-view').catch(() => null);
    const rows2 = await page.locator('[data-archive-view] + table tbody tr').count().catch(() => 0);
    await ctx.close();
    chk('軌跡圖選單有「近 3 個月／近 1 年／全部」', ['近 3 個月', '近 1 年', '全部'].every(o => opts.includes(o)), JSON.stringify(opts.slice(0, 12)));
    chk('資料庫預設每月最後一筆（12 列、標本月 3 筆）', mode1 === 'month' && rows1 === 12 && /本月 3 筆/.test(cnt), `${mode1} ${rows1} ${cnt}`);
    chk('切「全部」→ 逐筆列出（30 列起）', mode2 === 'all' && rows2 === 30, `${mode2} ${rows2}`);
  }
  /* ⑥ AMBER 列號防呆（2026-12-23）：刪除時一併送出這筆的日期與總資產；後端回 ROW_MOVED 時提示並重讀、不留錯誤狀態 */
  {
    const calls = [], dialogs = [];
    const rows = [{ _rowIndex: 2, 日期: '20261201', 台股: 100, 美股: 0, 加密貨幣: 0, 總資產: 100, 備註: '' }, { _rowIndex: 3, 日期: '20261215', 台股: 200, 美股: 0, 加密貨幣: 0, 總資產: 200, 備註: '' }];
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await ctx.newPage();
    page.on('pageerror', e => errors.push(`[列號防呆] ${e.message}`));
    page.on('dialog', d => { dialogs.push(d.message()); d.accept(); });
    await page.addInitScript(() => { const d = new Date(); try { localStorage.setItem('fos_daily_confirm_skip', d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0')); } catch (e) {} });
    await installRoutes(page, { fos: fosMock, amber: (a) => (a === 'getDashboardData' ? rows : a === 'deleteEntry' ? { status: 'error', code: 'ROW_MOVED' } : { status: 'mock-none' }) }, calls, blocked);
    await page.goto(ORIGIN, { waitUntil: 'domcontentloaded' });
    const pw = page.locator('input[type="password"]').first();
    await pw.waitFor({ timeout: 30000 }).catch(() => {});
    if (await pw.count() > 0) { await pw.fill('render-test'); await pw.press('Enter'); }
    await page.waitForSelector('[data-pnl-card]', { timeout: 30000 }).catch(() => {});
    await page.waitForTimeout(3500);   // 等快取期寫入鎖解除
    const yearBtn = page.locator('button:visible', { hasText: /^2026/ }).first();
    if (await yearBtn.count()) { await yearBtn.click().catch(() => {}); await page.waitForTimeout(600); }
    const del = page.locator('button:visible', { hasText: /^(DELETE|刪除|DEL)$/i }).first();
    const found = await del.count() > 0;
    const dashBefore = calls.filter(c => c.action === 'getDashboardData').length;
    if (found) { await del.click().catch(() => {}); await page.waitForTimeout(2500); }
    const d = calls.find(c => c.action === 'deleteEntry');
    const p = d ? (d.payload || (d.args && d.args[0]) || d.body) : null;
    const dashAfter = calls.filter(c => c.action === 'getDashboardData').length;
    await ctx.close();
    chk('找得到刪除按鈕', found);
    chk('刪除送出原本的日期與總資產', !!p && JSON.stringify(p).includes('"expectDate":"20261215"') && JSON.stringify(p).includes('"expectTotal":200'), JSON.stringify(p));
    chk('後端回 ROW_MOVED → 提示並重讀', dialogs.some(m => /位置剛變動/.test(m)) && dashAfter > dashBefore, JSON.stringify(dialogs) + ` dash ${dashBefore}→${dashAfter}`);
  }
  await browser.close();

  console.log('【預先編譯】');
  chk('全新瀏覽器開頁直接用 app.compiled.js，沒有下載 Babel', babelHits === 0, 'Babel 被下載 ' + babelHits + ' 次');
  console.log('【錯誤彙整】');
  chk('沒有未攔截例外或 React 錯誤', errors.length === 0, '\n      ' + errors.slice(0, 8).join('\n      '));
  if (blocked.length) console.log('    （已中止的未列名對外請求：' + [...new Set(blocked.map(u => new URL(u).host))].join(', ') + '）');

  console.log(`\n斷言 ${count} 條，失敗 ${fail} 條`);
  console.log(fail ? '>>> 有失敗' : '>>> 全部通過');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('verify-render 執行失敗：', e); process.exit(1); });
