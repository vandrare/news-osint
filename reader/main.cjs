'use strict';
const {app, BrowserWindow, WebContentsView, ipcMain, shell, screen} = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {execFileSync} = require('node:child_process');
const {centeredBounds,readerDimensions} = require('./geometry.cjs');

app.setName('news-osint-reader');
const statePath = process.env.NEWS_OSINT_READER_STATE || path.join(os.homedir(), '.local/state/news-osint/reader');
fs.mkdirSync(statePath, {recursive:true});
app.setPath('userData', statePath);
const ownInstance = app.requestSingleInstanceLock();
if (!ownInstance) app.quit();

let win, article, theme, themeKey = '', cssKey, pendingUrl;
let currentError = '', shellReady = false;
const BAR = 36;
function webUrl(value) {
  try { const url = new URL(value); return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password ? url.href : null; } catch { return null; }
}
function argumentUrl(argv) { return argv.map(value=>webUrl(value)).find(Boolean) || null; }
pendingUrl = argumentUrl(process.argv);
function readTheme() {
  const colors = {background:'#171612', foreground:'#e8dfcc', accent:'#d9a45d', muted:'#ac9d86', selection:'#51412b', dark_background:'#11100d'};
  for (const filename of ['.local/state/omarchy/current/theme/colors.toml', '.config/omarchy/current/theme/colors.toml']) {
    try {
      const text = fs.readFileSync(path.join(os.homedir(), filename), 'utf8');
      for (const match of text.matchAll(/^([a-z_]+)\s*=\s*"(#[0-9a-fA-F]{6})"/gm)) colors[match[1]] = match[2];
      break;
    } catch { /* Use the next theme path or built-in palette. */ }
  }
  return colors;
}
function sendState() {
  if (!win || win.isDestroyed() || !article || article.webContents.isDestroyed()) return;
  const contents = article.webContents;
  const url = webUrl(contents.getURL()) || pendingUrl;
  win.webContents.send('reader:state', {host:url ? new URL(url).hostname : 'Article reader',
    loading:contents.isLoading(), back:contents.navigationHistory.canGoBack(),
    forward:contents.navigationHistory.canGoForward(), error:currentError, theme});
}
async function paintScrollbars() {
  if (!article || article.webContents.isDestroyed()) return;
  const contents = article.webContents;
  const css = `*{scrollbar-width:thin!important;scrollbar-color:${theme.accent} ${theme.dark_background}!important}::-webkit-scrollbar{width:9px!important;height:9px!important}::-webkit-scrollbar-track{background:${theme.dark_background}!important}::-webkit-scrollbar-thumb{background:${theme.accent}!important;border:2px solid ${theme.dark_background}!important;border-radius:8px!important}`;
  try {
    if (cssKey) await contents.removeInsertedCSS(cssKey).catch(()=>{});
    cssKey = await contents.insertCSS(css, {cssOrigin:'user'});
  } catch { /* Navigation may have replaced the page while applying its scrollbar colors. */ }
}
function updateTheme() {
  const colors = readTheme(), key = JSON.stringify(colors);
  if (key === themeKey) return;
  theme = colors; themeKey = key;
  if (win && !win.isDestroyed()) win.setBackgroundColor(theme.accent);
  sendState(); paintScrollbars();
}
function layout() {
  if (!win || win.isDestroyed()) return;
  const {width,height} = win.contentView.getBounds();
  article.setBounds({x:1,y:BAR,width:Math.max(1,width-2),height:Math.max(1,height-BAR-1)});
}
function navigate(url) {
  const safe = webUrl(url);
  if (!safe || !article) return;
  pendingUrl = safe; currentError = ''; article.setVisible(true);
  article.webContents.loadURL(safe).catch(()=>{});
  if (win.isMinimized()) win.restore();
  if(shellReady){if(!win.isVisible())win.show();win.focus();}sendState();
}
function keyboard(event, input) {
  if (input.type !== 'keyDown') return;
  const modifier = input.control || input.meta;
  if (input.key === 'Escape' || (modifier && input.key.toLowerCase() === 'w')) { event.preventDefault(); win.close(); }
  else if (modifier && input.key.toLowerCase() === 'r') { event.preventDefault(); article.webContents.reload(); }
  else if (input.alt && input.key === 'ArrowLeft' && article.webContents.navigationHistory.canGoBack()) { event.preventDefault(); article.webContents.navigationHistory.goBack(); }
  else if (input.alt && input.key === 'ArrowRight' && article.webContents.navigationHistory.canGoForward()) { event.preventDefault(); article.webContents.navigationHistory.goForward(); }
}
function createWindow() {
  shellReady=false;theme = readTheme(); themeKey = JSON.stringify(theme);
  const area = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
  const dimensions=readerDimensions(process.argv);
  const bounds=centeredBounds({x:0,y:0,...dimensions},area,dimensions);
  if(process.env.HYPRLAND_INSTANCE_SIGNATURE){
    // Set initial compositor geometry before mapping: no visible move or resize.
    const rule=`if _G.news_osint_reader_rule then pcall(function() _G.news_osint_reader_rule:set_enabled(false) end) end; local effects={name="news-osint-reader-${process.pid}",match={class="^(electron|news-osint-reader)$",title="^News-OSINT Reader$"},float=true,center=true,no_anim=true,size={${bounds.width},${bounds.height}},suppress_event="maximize fullscreen"}; if hl.plugin and hl.plugin.hyprbars then effects["hyprbars:no_bar"]=true end; _G.news_osint_reader_rule=hl.window_rule(effects)`;
    try{execFileSync('hyprctl',['eval',rule],{timeout:1500,stdio:'pipe'});}catch{/* Native geometry remains available on other compositor versions. */}
  }
  win = new BrowserWindow({...bounds,
    minWidth:480,minHeight:360,frame:false,resizable:true,maximizable:false,fullscreenable:false,fullscreen:false,show:false,title:'News-OSINT Reader',
    backgroundColor:theme.accent,autoHideMenuBar:true,icon:path.join(__dirname,'../static/icon.svg'),
    webPreferences:{preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true}});
  win.setMenu(null);
  article = new WebContentsView({webPreferences:{contextIsolation:true,nodeIntegration:false,sandbox:true,
    webSecurity:true,allowRunningInsecureContent:false,partition:'persist:articles'}});
  // Preserve the browser's normal white backing for pages without a body color.
  article.setBackgroundColor('#ffffff');
  const session = article.webContents.session;
  session.setPermissionRequestHandler((_contents,_permission,callback)=>callback(false));
  session.setPermissionCheckHandler(()=>false);
  session.on('will-download',event=>event.preventDefault());
  win.contentView.addChildView(article); layout();
  win.on('resize',layout);
  win.contentView.on('bounds-changed',layout);
  win.on('show',layout);
  win.on('closed',()=>{if(!article.webContents.isDestroyed())article.webContents.close();win=null;});
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  win.webContents.on('will-navigate',event=>event.preventDefault());
  win.webContents.on('before-input-event',keyboard);
  win.webContents.on('did-finish-load',sendState);
  article.webContents.on('before-input-event',keyboard);
  article.webContents.setWindowOpenHandler(({url})=>{const safe=webUrl(url);if(safe)setImmediate(()=>navigate(safe));return {action:'deny'};});
  for (const event of ['will-navigate','will-redirect']) article.webContents.on(event,(e,url)=>{if(!webUrl(e.url || url))e.preventDefault();});
  article.webContents.on('did-start-loading',()=>{currentError='';article.setVisible(true);sendState();});
  for (const event of ['did-stop-loading','did-navigate','did-navigate-in-page','page-title-updated']) article.webContents.on(event,sendState);
  article.webContents.on('dom-ready',()=>{layout();paintScrollbars();sendState();});
  article.webContents.on('did-fail-load',(event,code,_description,_url,isMainFrame)=>{
    code = event.errorCode ?? code;
    isMainFrame = event.isMainFrame ?? isMainFrame;
    if(!isMainFrame || code===-3)return;
    currentError='This page could not load. Try again or use Open in system browser.';
    article.setVisible(false);sendState();
  });
  ipcMain.on('reader:action',(event,action)=>{
    if(!win || event.sender !== win.webContents)return;
    const contents=article.webContents;
    if(action==='close')win.close();
    else if(action==='back'&&contents.navigationHistory.canGoBack())contents.navigationHistory.goBack();
    else if(action==='forward'&&contents.navigationHistory.canGoForward())contents.navigationHistory.goForward();
    else if(action==='reload')navigate(webUrl(contents.getURL())||pendingUrl);
    else if(action==='external') {const url=webUrl(contents.getURL())||pendingUrl;if(url)shell.openExternal(url).catch(()=>{});}
  });
  win.loadURL(pathToFileURL(path.join(__dirname,'reader.html')).href).then(()=>{
    if(win&&!win.isDestroyed()){shellReady=true;win.show();layout();win.focus();}
  });
  if(pendingUrl)navigate(pendingUrl);
}
if (ownInstance) {
  app.on('second-instance',(_event,argv)=>{const url=argumentUrl(argv);if(url){if(win)navigate(url);else pendingUrl=url;}});
  app.whenReady().then(()=>{createWindow();const timer=setInterval(updateTheme,3000);timer.unref();});
  app.on('window-all-closed',()=>app.quit());
}
