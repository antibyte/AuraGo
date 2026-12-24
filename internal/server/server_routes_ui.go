package server

import (
	"bytes"
	"encoding/json"
	"fmt"
	"html/template"
	"io/fs"
	"mime"
	"net/http"
	"net/url"
	"os"
	pathpkg "path"
	"path/filepath"
	"regexp"
	"strings"
	"time"

	"aurago/internal/agent"
	"aurago/internal/config"
	"aurago/internal/httpstream"
	"aurago/internal/tools"
	"aurago/internal/webassets"
)

const desktopWidgetWorkspaceCSP = "sandbox allow-scripts allow-forms allow-modals; default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' data: blob:; font-src 'self'; connect-src 'self' https://api.open-meteo.com https://geocoding-api.open-meteo.com; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'self'"
const desktopAppWorkspaceCSP = "sandbox allow-scripts allow-forms allow-modals; default-src 'none'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; media-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'self'"
const desktopNasscadEngineOrigin = "http://127.0.0.1:8765"
const desktopWidgetAutoResizeMarker = "data-aurago-widget-auto-resize"
const desktopPrinterCameraRecoveryMarker = "data-aurago-printer-camera-recovery"
const desktopAppKeyBridgeMarker = "data-aurago-app-key-bridge"

// Agent-produced workspace files have no authority to run active content in
// the application origin. Explicit Desktop app routes own their separate CSP.
func setWorkspaceFileResponseHeaders(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("X-Content-Type-Options", "nosniff")
	contentType := mime.TypeByExtension(strings.ToLower(pathpkg.Ext(r.URL.Path)))
	media := strings.HasPrefix(contentType, "audio/") || strings.HasPrefix(contentType, "video/") ||
		(strings.HasPrefix(contentType, "image/") && !strings.Contains(contentType, "svg"))
	safe := media || contentType == "application/pdf" || strings.HasPrefix(contentType, "text/plain")
	if !safe {
		w.Header().Set("Content-Type", "application/octet-stream")
		w.Header().Set("Content-Disposition", mime.FormatMediaType("attachment", map[string]string{"filename": pathpkg.Base(r.URL.Path)}))
		w.Header().Set("Content-Security-Policy", "sandbox; default-src 'none'; base-uri 'none'; form-action 'none'")
	} else if media {
		w.Header().Set("Content-Type", contentType)
	}
}

var desktopPrinterCameraProxyPattern = regexp.MustCompile(`/api/3d-printers/[^"'<>\\\s)]+/camera/stream(?:\?[^"'<>\\\s)]*)?`)

// The first alternative swallows module script tags: a module is identified by its full
// address, so an import of the entry file without desktop_v would run it a second time.
var desktopAppResourceAttrPattern = regexp.MustCompile(`(?i:<script\b[^>]*\btype\s*=\s*["']?\s*module\b[^>]*>)|\b(src|href)=(["'])([^"']+)(["'])`)
var desktopAppExternalScriptPattern = regexp.MustCompile(`(?is)<script\b[^>]*\bsrc=["']([^"']+)["'][^>]*>\s*</script>`)

// A backend restart must not change the identity of browser resources.
var uiBuildVersion = webassets.SetID
var uiFiles fs.FS = webassets.Namespace("ui")

func castMediaContentType(filename string) string {
	if contentType, ok := tools.CastMediaMIMEType(filename); ok {
		return contentType
	}
	return "application/octet-stream"
}

func chromecastMediaServerBindHost(host string) string {
	normalized := strings.TrimSpace(strings.ToLower(host))
	switch normalized {
	case "", "0.0.0.0", "127.0.0.1", "localhost", "::1", "[::1]":
		return "0.0.0.0"
	default:
		return host
	}
}

var uiI18NSections = map[string][]string{
	"config":    {"config", "chat", "help", "security", "shared", "ruview", "personality_dynamics", "personality_legacy"},
	"dashboard": {"dashboard", "chat", "config", "knowledge", "shared", "personality_dynamics"},
	// Desktop shell embeds only desktop.* (+ common via GetJSONForSections).
	// App prefixes (cheater, pixel, chat, …) load on demand via /api/i18n?sections=
	// when module-loader loads the app. Omitting config alone saves ~250KB.
	"desktop":     {"desktop"},
	"plans":       {"plans", "chat", "config", "shared"},
	"missions":    {"missions", "chat", "config", "shared"},
	"cheatsheets": {"cheatsheets", "chat", "config", "shared"},
	"media":       {"media", "gallery", "chat", "config", "shared"},
	"knowledge":   {"knowledge", "chat", "config", "shared"},
	"containers":  {"containers", "chat", "config", "shared"},
	"truenas":     {"truenas", "chat", "config", "shared"},
	"skills":      {"skills", "chat", "config", "shared"},
	"invasion":    {"invasion", "chat", "config", "shared"},
	"setup":       {"setup", "chat", "config", "shared"},
	"chat":        {"chat", "config", "plans", "pwa", "shared", "viewer", "personality_legacy"},
	"404":         {"notfound"},
}

const uiI18NSectionsDataKey = "_I18NSections"

// dashboardSectionPartials lists the dashboard section partials in sidebar order. The ui asset namespace
// serves manifest paths only (no glob), so the list is explicit; TestDashboardTemplatePartialsAreListedAndPacked
// keeps it equal to ui/dashboard/sections.
var dashboardSectionPartials = []string{
	"dashboard/sections/overview.html",
	"dashboard/sections/personality.html",
	"dashboard/sections/memory.html",
	"dashboard/sections/user.html",
	"dashboard/sections/knowledge.html",
	"dashboard/sections/filesync.html",
	"dashboard/sections/problems.html",
	"dashboard/sections/automations.html",
	"dashboard/sections/system.html",
	"dashboard/sections/audit.html",
	"dashboard/sections/logs.html",
	"dashboard/sections/llm.html",
	"dashboard/sections/prompts.html",
	"dashboard/sections/tools.html",
}

// parseDashboardTemplate parses ui/dashboard.html together with its section partials.
func parseDashboardTemplate(fsys fs.FS) (*template.Template, error) {
	return parseUIPage(fsys, "dashboard.html", dashboardSectionPartials...)
}

// uiAppHeaderPartial is the shared workspace header (templates "app-header",
// "brand-lockup" and the empty slot blocks). It is appended to every page that
// may use it; pages that never call it render unchanged.
const uiAppHeaderPartial = "partials/app-header.html"

// parseUIPage parses a page template together with extra files and the shared
// app-header partial. Use it for every page parse site.
func parseUIPage(fsys fs.FS, file string, extra ...string) (*template.Template, error) {
	files := append([]string{file}, extra...)
	files = append(files, uiAppHeaderPartial)
	return template.ParseFS(fsys, files...)
}

// uiTemplateData returns the common template data map shared by all HTML pages.
// The optional page key selects sections through the centralized manifest. With
// no page key, the full language blob remains available for compatibility.
func uiTemplateData(lang string, pages ...string) map[string]interface{} {
	data := map[string]interface{}{
		"Lang":         lang,
		"BuildVersion": uiBuildVersion,
	}
	if len(pages) == 1 {
		data["Page"] = pages[0]
		if sections, ok := uiI18NSections[pages[0]]; ok {
			data[uiI18NSectionsDataKey] = append([]string(nil), sections...)
		}
	}
	setTemplateDataJSON(data, nil)
	return data
}

func setTemplateDataJSON(data map[string]interface{}, extra map[string]any, sections ...string) {
	lang, _ := data["Lang"].(string)
	if len(sections) == 0 {
		if stored, ok := data[uiI18NSectionsDataKey].([]string); ok {
			sections = stored
		}
	}
	payload := map[string]any{
		"systemLang":   lang,
		"buildVersion": uiBuildVersion,
		"i18n":         json.RawMessage(getI18NJSONForSections(lang, sections...)),
	}
	for key, value := range extra {
		payload[key] = value
	}
	data["TemplateDataJSON"] = safeTemplateDataJSON(payload)
}

func safeTemplateDataJSON(payload map[string]any) template.JS {
	out, err := json.Marshal(payload)
	if err != nil {
		return template.JS(`{}`)
	}
	return template.JS(out)
}

// notFoundResponseWriter wraps http.ResponseWriter to detect 404 responses
// from the static file server so we can serve a branded 404 page instead.
type notFoundResponseWriter struct {
	http.ResponseWriter
	path     string
	notFound bool
}

func (w *notFoundResponseWriter) WriteHeader(code int) {
	if code == http.StatusNotFound {
		w.notFound = true
		return
	}
	w.ResponseWriter.WriteHeader(code)
}

func (w *notFoundResponseWriter) Write(b []byte) (int, error) {
	if w.notFound {
		return len(b), nil
	}
	return w.ResponseWriter.Write(b)
}

const desktopWidgetAutoResizeScript = `<script data-aurago-widget-auto-resize>(function(){
if(window.__auragoWidgetAutoResize)return;
window.__auragoWidgetAutoResize=true;
var params=new URLSearchParams(location.search);
if(!params.get('widget_id')||!window.parent||window.parent===window)return;
var frame=0,lastResizePayload=null,lastResizePostAt=0;
function measure(){
var doc=document.documentElement,body=document.body,width=0,height=0,sx=window.scrollX||0,sy=window.scrollY||0;
var viewportWidth=window.innerWidth||doc.clientWidth||(body&&body.clientWidth)||0;
var viewportHeight=window.innerHeight||doc.clientHeight||(body&&body.clientHeight)||0;
function include(node){
if(!node)return;
var rect=typeof node.getBoundingClientRect==='function'?node.getBoundingClientRect():null;
var left=rect?rect.left+sx:0,top=rect?rect.top+sy:0;
width=Math.max(width,node.scrollWidth||0,node.offsetWidth||0,node.clientWidth||0,rect?rect.right+sx:0,left+(node.scrollWidth||0));
if(node===doc||node===body)return;
var nodeHeight=Math.max(node.clientHeight||0,node.offsetHeight||0,rect?rect.height:0);
var fillsViewport=viewportHeight>0&&nodeHeight>=viewportHeight-2&&(node.scrollHeight||0)<=nodeHeight+2&&node.children&&node.children.length;
if(fillsViewport)return;
height=Math.max(height,node.scrollHeight||0,node.offsetHeight||0,node.clientHeight||0,rect?rect.bottom+sy:0,top+(node.scrollHeight||0));
}
include(doc);
include(body);
if(body)body.querySelectorAll('*').forEach(include);
var documentScrollHeight=Math.max(doc.scrollHeight||0,body?body.scrollHeight||0:0,body?body.offsetHeight||0:0);
var contentOverflowsViewport=viewportHeight>0&&documentScrollHeight>viewportHeight+2;
if(contentOverflowsViewport)height=Math.max(height,documentScrollHeight);
return{width:Math.ceil(width),height:Math.ceil(Math.max(height,1)),viewportWidth:Math.ceil(viewportWidth),viewportHeight:Math.ceil(viewportHeight)};
}
function shouldPostResize(next){
if(!next)return false;
var now=Date.now();
if(lastResizePayload&&now-lastResizePostAt<250)return false;
if(!lastResizePayload){lastResizePayload=next;lastResizePostAt=now;return true;}
var changed=Math.abs(next.width-lastResizePayload.width)>2||Math.abs(next.height-lastResizePayload.height)>2;
if(changed){lastResizePayload=next;lastResizePostAt=now;}
return changed;
}
function send(){
if(frame)cancelAnimationFrame(frame);
frame=requestAnimationFrame(function(){
frame=0;
var payload=measure();
if(!shouldPostResize(payload))return;
window.parent.postMessage({type:'aurago.desktop.request',action:'desktop:widget:resize',payload:payload},'*');
});
}
function start(){
send();
if(window.ResizeObserver){
var ro=new ResizeObserver(send);
if(document.documentElement)ro.observe(document.documentElement);
if(document.body)ro.observe(document.body);
}
if(window.MutationObserver&&document.body)new MutationObserver(send).observe(document.body,{childList:true,subtree:true,attributes:true,characterData:true});
window.addEventListener('load',send,{once:true});
window.addEventListener('resize',send);
if(document.fonts&&document.fonts.ready)document.fonts.ready.then(send).catch(function(){});
[100,500,1500].forEach(function(ms){setTimeout(send,ms);});
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
})();</script>`

const desktopPrinterCameraRecoveryScript = `<script data-aurago-printer-camera-recovery>(function(){
if(window.__auragoPrinterCameraRecovery||!window.parent||window.parent===window)return;
window.__auragoPrinterCameraRecovery=true;
function isStreamImage(target){return target&&target.tagName==='IMG'&&String(target.currentSrc||target.src||'').indexOf('/api/3d-printers/')>=0;}
function reload(reason){
if(document.hidden)return;
window.parent.postMessage({type:'aurago.desktop.request',action:'desktop:widget:reload',payload:{reason:reason||''}},'*');
}
document.addEventListener('visibilitychange',function(){if(!document.hidden)reload('visible');});
document.addEventListener('error',function(event){
var target=event&&event.target;
if(isStreamImage(target))reload('error');
},true);
if(window.MutationObserver)new MutationObserver(function(records){
for(var i=0;i<records.length;i++){if(isStreamImage(records[i].target)){reload('source');break;}}
}).observe(document.documentElement,{subtree:true,attributes:true,attributeFilter:['src']});
})();</script>`

const desktopAppKeyBridgeScript = `<script data-aurago-app-key-bridge>(function(){
if(window.__auragoAppKeyBridge)return;
window.__auragoAppKeyBridge=true;
function installStorageShim(name){
try{var nativeStore=window[name],probe='__aurago_storage_probe__';nativeStore.setItem(probe,'1');nativeStore.removeItem(probe);return;}catch(_){}
var data=Object.create(null);
var shim={get length(){return Object.keys(data).length;},key:function(index){var keys=Object.keys(data);return keys[index]||null;},getItem:function(key){key=String(key);return Object.prototype.hasOwnProperty.call(data,key)?data[key]:null;},setItem:function(key,value){data[String(key)]=String(value);},removeItem:function(key){delete data[String(key)];},clear:function(){data=Object.create(null);}};
try{Object.defineProperty(window,name,{value:shim,configurable:true});}catch(_){try{window[name]=shim;}catch(__){}}
}
installStorageShim('localStorage');
installStorageShim('sessionStorage');
var keyboardHandlers={keydown:[],keyup:[]};
var originalWindowAddEventListener=window.addEventListener.bind(window);
window.addEventListener=function(type,handler,options){
if((type==='keydown'||type==='keyup')&&typeof handler==='function')keyboardHandlers[type].push(handler);
return originalWindowAddEventListener(type,handler,options);
};
function dispatchKeyboardEvent(msg){
var eventType=msg.eventType==='keyup'?'keyup':'keydown';
var key=String(msg.key||''),code=String(msg.code||'');
if(!code&&(key===' '||key==='Spacebar'))code='Space';
if(!key&&code==='Space')key=' ';
var eventObject={key:key,code:code,location:Number(msg.location)||0,ctrlKey:!!msg.ctrlKey,shiftKey:!!msg.shiftKey,altKey:!!msg.altKey,metaKey:!!msg.metaKey,repeat:!!msg.repeat,type:eventType,defaultPrevented:false,preventDefault:function(){this.defaultPrevented=true;},stopPropagation:function(){}};
keyboardHandlers[eventType].slice().forEach(function(handler){try{handler.call(window,eventObject);}catch(_){}});
var init={key:key,code:code,location:eventObject.location,ctrlKey:eventObject.ctrlKey,shiftKey:eventObject.shiftKey,altKey:eventObject.altKey,metaKey:eventObject.metaKey,repeat:eventObject.repeat,bubbles:true,cancelable:true};
function dispatch(target){
if(!target||typeof target.dispatchEvent!=='function')return;
try{var keyEvent=new KeyboardEvent(eventType,init);target.dispatchEvent(keyEvent);}catch(_){}
}
var active=document.activeElement;
if(active&&active!==document.body&&active!==document.documentElement)dispatch(active);
try{document.querySelectorAll('canvas,[tabindex]').forEach(dispatch);}catch(_){}
document.dispatchEvent(new KeyboardEvent(eventType,init));
window.dispatchEvent(new KeyboardEvent(eventType,init));
}
var channelBridge=window.__AURAGO_DESKTOP_SDK_CHANNEL__;
if(channelBridge&&typeof channelBridge.onPort==='function')channelBridge.onPort(function(port){
if(!port||typeof port.addEventListener!=='function')return;
port.addEventListener('message',function(event){
var msg=event&&event.data;
if(!msg||msg.type!=='aurago.desktop.key-event'||(msg.eventType!=='keydown'&&msg.eventType!=='keyup'))return;
dispatchKeyboardEvent(msg);
});
port.start();
});
})();</script>`

func shouldInjectDesktopWidgetAutoResize(r *http.Request) bool {
	if r == nil || (r.Method != http.MethodGet && r.Method != http.MethodHead) {
		return false
	}
	if strings.TrimSpace(r.URL.Query().Get("widget_id")) == "" {
		return false
	}
	ext := strings.ToLower(filepath.Ext(r.URL.Path))
	return ext == ".html" || ext == ".htm"
}

func injectDesktopWidgetAutoResizeHTML(content []byte) []byte {
	return injectDesktopHTMLScript(content, desktopWidgetAutoResizeMarker, desktopWidgetAutoResizeScript)
}

func injectDesktopHTMLScript(content []byte, marker, script string) []byte {
	if len(content) == 0 || bytes.Contains(content, []byte(marker)) {
		return content
	}
	lower := bytes.ToLower(content)
	if idx := bytes.LastIndex(lower, []byte("</body>")); idx >= 0 {
		out := make([]byte, 0, len(content)+len(script))
		out = append(out, content[:idx]...)
		out = append(out, script...)
		out = append(out, content[idx:]...)
		return out
	}
	out := make([]byte, 0, len(content)+len(script))
	out = append(out, content...)
	out = append(out, script...)
	return out
}

func injectDesktopAppKeyBridgeHTML(content []byte) []byte {
	if len(content) == 0 || bytes.Contains(content, []byte(desktopAppKeyBridgeMarker)) {
		return content
	}
	lower := bytes.ToLower(content)
	if channel := bytes.Index(lower, []byte(desktopSDKChannelMarker)); channel >= 0 {
		if end := bytes.Index(lower[channel:], []byte("</script>")); end >= 0 {
			insertAt := channel + end + len("</script>")
			out := make([]byte, 0, len(content)+len(desktopAppKeyBridgeScript))
			out = append(out, content[:insertAt]...)
			out = append(out, desktopAppKeyBridgeScript...)
			out = append(out, content[insertAt:]...)
			return out
		}
	}
	if idx := bytes.Index(lower, []byte("<head")); idx >= 0 {
		if end := bytes.IndexByte(content[idx:], '>'); end >= 0 {
			insertAt := idx + end + 1
			out := make([]byte, 0, len(content)+len(desktopAppKeyBridgeScript))
			out = append(out, content[:insertAt]...)
			out = append(out, desktopAppKeyBridgeScript...)
			out = append(out, content[insertAt:]...)
			return out
		}
	}
	if idx := bytes.Index(lower, []byte("<script")); idx >= 0 {
		out := make([]byte, 0, len(content)+len(desktopAppKeyBridgeScript))
		out = append(out, content[:idx]...)
		out = append(out, desktopAppKeyBridgeScript...)
		out = append(out, content[idx:]...)
		return out
	}
	if idx := bytes.Index(lower, []byte("<body")); idx >= 0 {
		if end := bytes.IndexByte(content[idx:], '>'); end >= 0 {
			insertAt := idx + end + 1
			out := make([]byte, 0, len(content)+len(desktopAppKeyBridgeScript))
			out = append(out, content[:insertAt]...)
			out = append(out, desktopAppKeyBridgeScript...)
			out = append(out, content[insertAt:]...)
			return out
		}
	}
	out := make([]byte, 0, len(content)+len(desktopAppKeyBridgeScript))
	out = append(out, desktopAppKeyBridgeScript...)
	out = append(out, content...)
	return out
}

func serveDesktopWidgetAutoResizeHTML(w http.ResponseWriter, r *http.Request, desktopDir string, cfg *config.Config) bool {
	if !shouldInjectDesktopWidgetAutoResize(r) {
		return false
	}
	relPath, err := normalizeDesktopEmbedPath(strings.TrimPrefix(r.URL.Path, "/files/desktop/"))
	if err != nil {
		http.NotFound(w, r)
		return true
	}
	content, info, err := readRootBoundFile(desktopDir, relPath)
	if err != nil {
		// The root-bound file handler answers for an unreadable or escaping
		// path with the same rules (404, or 403 for a permission error).
		return false
	}
	content = prepareDesktopHTMLContentForEmbed(content, cfg, desktopTicketFromRequest(r))
	content = injectDesktopSDKChannelHTML(injectDesktopWidgetAutoResizeHTML(content))
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Referrer-Policy", "no-referrer")
	w.Header().Set("Content-Security-Policy", desktopWidgetWorkspaceCSP)
	http.ServeContent(w, r, filepath.Base(relPath), info.ModTime(), bytes.NewReader(content))
	return true
}

func desktopWorkspaceCSPForPath(requestPath string) string {
	rel := strings.TrimPrefix(requestPath, "/files/desktop/")
	rel = strings.TrimPrefix(filepath.ToSlash(rel), "/")
	if strings.HasPrefix(rel, "Apps/") {
		return desktopAppWorkspaceCSP
	}
	return desktopWidgetWorkspaceCSP
}

func desktopRequestOrigin(r *http.Request) string {
	if r == nil || r.URL == nil {
		return ""
	}
	host := strings.TrimSpace(r.Host)
	if host == "" {
		return ""
	}
	scheme := "https"
	if r.TLS == nil {
		if forwarded := strings.TrimSpace(r.Header.Get("X-Forwarded-Proto")); forwarded != "" {
			scheme = strings.ToLower(strings.TrimSpace(strings.Split(forwarded, ",")[0]))
		} else if strings.EqualFold(r.URL.Scheme, "http") {
			scheme = "http"
		}
	}
	return scheme + "://" + host
}

func desktopAppWorkspaceCSPForRequest(r *http.Request) string {
	csp := desktopAppWorkspaceCSP
	if r != nil && strings.HasPrefix(strings.TrimPrefix(filepath.ToSlash(r.URL.Path), "/files/desktop/"), "Apps/nasscad/") {
		// IFC reads an embedded data URL. OpenSCAD and Manifold start local
		// blob workers without granting the workspace a same-origin principal.
		csp = strings.Replace(csp, "connect-src 'self'", "connect-src 'self' "+desktopNasscadEngineOrigin+" data:; worker-src blob:", 1)
	}
	origin := desktopRequestOrigin(r)
	if origin == "" {
		return csp
	}
	for _, directive := range []string{"script-src", "style-src", "font-src"} {
		csp = strings.Replace(csp, directive+" ", directive+" "+origin+" ", 1)
	}
	return csp
}

func desktopWorkspaceCSPForRequest(r *http.Request) string {
	if r == nil {
		return desktopWidgetWorkspaceCSP
	}
	requestPath := r.URL.Path
	rel := strings.TrimPrefix(requestPath, "/files/desktop/")
	rel = strings.TrimPrefix(filepath.ToSlash(rel), "/")
	if strings.HasPrefix(rel, "Apps/") {
		return desktopAppWorkspaceCSPForRequest(r)
	}
	return desktopWidgetWorkspaceCSP
}

func setDesktopFileResponseHeaders(w http.ResponseWriter, r *http.Request) {
	requestPath := ""
	if r != nil && r.URL != nil {
		requestPath = r.URL.Path
	}
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Cache-Control", "no-store, no-cache, must-revalidate, private")
	w.Header().Set("Pragma", "no-cache")
	w.Header().Set("Content-Security-Policy", desktopWorkspaceCSPForRequest(r))
	w.Header().Add("Permissions-Policy", "usb=()")
	if !shouldServeDesktopFileInline(requestPath) {
		filename := filepath.Base(strings.TrimPrefix(requestPath, "/files/desktop/"))
		if filename == "." || filename == string(filepath.Separator) || strings.TrimSpace(filename) == "" {
			filename = "download"
		}
		w.Header().Set("Content-Disposition", mime.FormatMediaType("attachment", map[string]string{"filename": filename}))
	}
}

func shouldServeDesktopFileInline(requestPath string) bool {
	ext := strings.ToLower(filepath.Ext(strings.TrimSpace(requestPath)))
	switch ext {
	case ".html", ".htm", ".css", ".js", ".mjs", ".json", ".webmanifest",
		".png", ".jpg", ".jpeg", ".gif", ".webp", ".avif", ".ico",
		".mp3", ".wav", ".ogg", ".m4a", ".mp4", ".m4v", ".webm", ".mov", ".ogv",
		".woff", ".woff2", ".ttf", ".otf", ".wasm", ".glb":
		return true
	default:
		return false
	}
}

func serveDesktopExactIndexFile(w http.ResponseWriter, r *http.Request, desktopDir string, cfg *config.Config) bool {
	relPath, err := normalizeDesktopEmbedPath(strings.TrimPrefix(r.URL.Path, "/files/desktop/"))
	ext := strings.ToLower(filepath.Ext(relPath))
	appHTML := (strings.HasPrefix(relPath, "Apps/") || strings.HasPrefix(relPath, "Widgets/")) && (ext == ".html" || ext == ".htm")
	if err != nil || (!strings.EqualFold(filepath.Base(relPath), "index.html") && !appHTML) {
		return false
	}
	content, info, err := readRootBoundFile(desktopDir, relPath)
	if err != nil {
		http.NotFound(w, r)
		return true
	}
	content = inlineDesktopAppSiblingScripts(content, desktopDir, relPath, desktopAppFilesFrom(r))
	embedToken := desktopTicketFromRequest(r)
	content = prepareDesktopHTMLContentForEmbed(content, cfg, embedToken)
	content = injectDesktopSDKChannelHTML(content)
	content = rewriteDesktopAppResourceURLs(content, info.ModTime(), embedToken)
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store, no-cache, must-revalidate, private")
	w.Header().Set("Pragma", "no-cache")
	w.Header().Set("Referrer-Policy", "no-referrer")
	w.Header().Set("Content-Security-Policy", desktopAppWorkspaceCSPForRequest(r))
	w.Header().Add("Permissions-Policy", "usb=()")
	http.ServeContent(w, r, filepath.Base(relPath), info.ModTime(), bytes.NewReader(injectDesktopAppKeyBridgeHTML(content)))
	return true
}

// inlineDesktopAppSiblingScripts inlines the sibling scripts of the page at the
// slash-separated indexRelPath inside desktopDir. Module, defer, async and
// nomodule tags stay external when files reports that the frame can load their
// file; without the cookie nothing unpublished is inlined. A sibling must name a
// path inside the index's folder; it is read root-bound to desktopDir, so links
// that stay inside the desktop directory keep working.
func inlineDesktopAppSiblingScripts(content []byte, desktopDir, indexRelPath string, files desktopAppFiles) []byte {
	if len(content) == 0 || !bytes.Contains(content, []byte(`<script`)) {
		return content
	}
	indexRelDir := pathpkg.Dir(indexRelPath)
	indexDir := filepath.Join(desktopDir, filepath.FromSlash(indexRelDir))
	indexDirAbs, err := filepath.Abs(indexDir)
	if err != nil {
		return content
	}
	return desktopAppExternalScriptPattern.ReplaceAllFunc(content, func(match []byte) []byte {
		parts := desktopAppExternalScriptPattern.FindSubmatch(match)
		if len(parts) != 2 {
			return match
		}
		src := strings.TrimSpace(string(parts[1]))
		if !shouldInlineDesktopAppSiblingAsset(src) {
			return match
		}
		assetPath := filepath.Join(indexDir, filepath.FromSlash(src))
		assetAbs, err := filepath.Abs(assetPath)
		if err != nil || !desktopPathWithinRoot(indexDirAbs, assetAbs) {
			return match
		}
		sibling := pathpkg.Join(indexRelDir, src)
		module, external := desktopScriptLoading(match)
		published := files.published != nil && (external || files.only) && files.published(sibling)
		if external && published || files.only && !published {
			return match
		}
		data, _, err := readRootBoundFile(desktopDir, sibling)
		if err != nil || len(data) == 0 {
			return match
		}
		out := make([]byte, 0, len(data)+16)
		open := "<script>\n"
		if module {
			open = "<script type=\"module\">\n"
		}
		out = append(out, open...)
		out = append(out, data...)
		out = append(out, "\n</script>"...)
		return out
	})
}

func shouldInlineDesktopAppSiblingAsset(src string) bool {
	if src == "" || strings.Contains(src, "://") || strings.HasPrefix(src, "//") || strings.HasPrefix(src, "/") {
		return false
	}
	if strings.Contains(src, "..") || strings.Contains(src, `\`) {
		return false
	}
	ext := strings.ToLower(filepath.Ext(src))
	return ext == ".js" || ext == ".mjs"
}

func desktopPathWithinRoot(rootAbs, candidateAbs string) bool {
	rel, err := filepath.Rel(rootAbs, candidateAbs)
	if err != nil {
		return false
	}
	if rel == ".." || strings.HasPrefix(rel, ".."+string(os.PathSeparator)) || filepath.IsAbs(rel) {
		return false
	}
	return true
}

func rewriteDesktopAppResourceURLs(content []byte, modTime time.Time, _ string) []byte {
	if len(content) == 0 {
		return content
	}
	version := fmt.Sprintf("%d", modTime.UnixNano())
	rewritten := desktopAppResourceAttrPattern.ReplaceAllStringFunc(string(content), func(match string) string {
		parts := desktopAppResourceAttrPattern.FindStringSubmatch(match)
		if len(parts) != 5 || parts[1] == "" {
			return match
		}
		value := strings.TrimSpace(parts[3])
		if !shouldCacheBustDesktopAppResource(value) {
			return match
		}
		separator := "?"
		if strings.Contains(value, "?") {
			separator = "&"
		}
		value = value + separator + "desktop_v=" + url.QueryEscape(version)
		return parts[1] + "=" + parts[2] + value + parts[4]
	})
	return []byte(rewritten)
}

func shouldCacheBustDesktopAppResource(value string) bool {
	if value == "" {
		return false
	}
	lower := strings.ToLower(value)
	if strings.HasPrefix(value, "#") || strings.HasPrefix(value, "/") || strings.HasPrefix(value, "//") {
		return false
	}
	for _, prefix := range []string{"http://", "https://", "data:", "blob:", "mailto:", "tel:", "javascript:", "about:"} {
		if strings.HasPrefix(lower, prefix) {
			return false
		}
	}
	return true
}

func prepareDesktopHTMLContentForEmbed(content []byte, cfg *config.Config, embedToken string) []byte {
	rewritten := tools.RewriteVirtualDesktopPrinterCameraURLs(cfg, string(content))
	rewritten = appendDesktopTokenToPrinterCameraProxies(rewritten, desktopEmbedResourceTokenIssuer(cfg, embedToken))
	prepared := []byte(rewritten)
	if desktopPrinterCameraProxyPattern.MatchString(rewritten) {
		prepared = injectDesktopHTMLScript(prepared, desktopPrinterCameraRecoveryMarker, desktopPrinterCameraRecoveryScript)
	}
	return prepared
}

func desktopEmbedResourceTokenIssuer(cfg *config.Config, embedToken string) func(string) (string, error) {
	if cfg == nil || strings.TrimSpace(embedToken) == "" || strings.TrimSpace(cfg.Auth.SessionSecret) == "" {
		return nil
	}
	secret := cfg.Auth.SessionSecret
	return func(resourcePath string) (string, error) {
		return issueDesktopEmbedResourceToken(secret, resourcePath, time.Now())
	}
}

func appendDesktopTokenToPrinterCameraProxies(content string, issueToken func(string) (string, error)) string {
	if content == "" || issueToken == nil {
		return content
	}
	return desktopPrinterCameraProxyPattern.ReplaceAllStringFunc(content, func(match string) string {
		parsed, err := url.Parse(match)
		if err != nil || !isDesktopEmbedResourcePath(parsed.Path) {
			return match
		}
		token, err := issueToken(parsed.Path)
		if err != nil || strings.TrimSpace(token) == "" {
			return match
		}
		return desktopTicketPrefix + url.PathEscape(token) + parsed.String()
	})
}

func (s *Server) registerUIRoutes(mux *http.ServeMux, shutdownCh chan struct{}) (*http.Server, error) {
	_ = mime.AddExtensionType(".css", "text/css; charset=utf-8")
	_ = mime.AddExtensionType(".js", "application/javascript; charset=utf-8")
	_ = mime.AddExtensionType(".mjs", "application/javascript; charset=utf-8")
	_ = mime.AddExtensionType(".glb", "model/gltf-binary")
	_ = mime.AddExtensionType(".wasm", "application/wasm")
	_ = mime.AddExtensionType(".woff", "font/woff")
	_ = mime.AddExtensionType(".woff2", "font/woff2")
	_ = mime.AddExtensionType(".webmanifest", "application/manifest+json")
	_ = mime.AddExtensionType(".mp4", "video/mp4")
	_ = mime.AddExtensionType(".m4v", "video/mp4")
	_ = mime.AddExtensionType(".webm", "video/webm")
	_ = mime.AddExtensionType(".mov", "video/quicktime")
	_ = mime.AddExtensionType(".ogv", "video/ogg")

	s.registerAssetRecoveryRoutes(mux)
	s.registerUnkernelRoutes(mux)
	uiFS := uiFiles
	if _, err := fs.Stat(uiFS, "index.html"); err != nil {
		s.registerRecoveryUI(mux)
	} else {

		// Load i18n translations from embedded ui/lang/ directory
		loadI18N(uiFS, s.Logger)

		tmpl, err := template.ParseFS(uiFS, "index.html")
		if err != nil {
			s.Logger.Error("Failed to parse UI template", "error", err)
		}

		// Config page (separate template, guarded by WebConfig.Enabled)
		if s.Cfg.WebConfig.Enabled {
			cfgTmpl, cfgErr := parseUIPage(uiFS, "config.html")
			if cfgErr != nil {
				s.Logger.Error("Failed to parse config UI template", "error", cfgErr)
			}
			mux.HandleFunc("/config", func(w http.ResponseWriter, r *http.Request) {
				if cfgTmpl == nil {
					http.Error(w, "Config template error", http.StatusInternalServerError)
					return
				}
				lang := normalizeLang(s.Cfg.Server.UILanguage)
				data := uiTemplateData(lang, "config")
				setTemplateDataJSON(data, map[string]any{
					"i18nMeta": json.RawMessage(getI18NMetaJSON()),
				})
				if err := executeUIPageTemplate(w, cfgTmpl, data); err != nil {
					s.Logger.Error("Failed to execute config template", "error", err)
					http.Error(w, "Template render error", http.StatusInternalServerError)
				}
			})
			// Serve the help texts JSON
			mux.HandleFunc("/config_help.json", func(w http.ResponseWriter, r *http.Request) {
				helpData, err := fs.ReadFile(uiFS, "config_help.json")
				if err != nil {
					http.Error(w, "Not found", http.StatusNotFound)
					return
				}
				w.Header().Set("Content-Type", "application/json")
				w.Write(helpData)
			})
			s.Logger.Info("Config UI enabled at /config")

			// Dashboard page (separate template, guarded by WebConfig.Enabled)
			dashTmpl, dashErr := parseDashboardTemplate(uiFS)
			if dashErr != nil {
				s.Logger.Error("Failed to parse dashboard UI template", "error", dashErr)
			}
			mux.HandleFunc("/dashboard", func(w http.ResponseWriter, r *http.Request) {
				if dashTmpl == nil {
					http.Error(w, "Dashboard template error", http.StatusInternalServerError)
					return
				}
				lang := normalizeLang(s.Cfg.Server.UILanguage)
				data := uiTemplateData(lang, "dashboard")
				if err := executeUIPageTemplate(w, dashTmpl, data); err != nil {
					s.Logger.Error("Failed to execute dashboard template", "error", err)
					http.Error(w, "Template render error", http.StatusInternalServerError)
				}
			})
			s.Logger.Info("Dashboard UI enabled at /dashboard")

			desktopTmpl, desktopErr := template.ParseFS(uiFS, "desktop.html")
			if desktopErr != nil {
				s.Logger.Error("Failed to parse desktop UI template", "error", desktopErr)
			}
			mux.HandleFunc("/desktop", func(w http.ResponseWriter, r *http.Request) {
				if desktopTmpl == nil {
					http.Error(w, "Desktop template error", http.StatusInternalServerError)
					return
				}
				lang := normalizeLang(s.Cfg.Server.UILanguage)
				data := uiTemplateData(lang, "desktop")
				if err := executeUIPageTemplate(w, desktopTmpl, data); err != nil {
					s.Logger.Error("Failed to execute desktop template", "error", err)
					http.Error(w, "Template render error", http.StatusInternalServerError)
				}
			})
			mux.HandleFunc("/virtual-computers", func(w http.ResponseWriter, r *http.Request) {
				http.Redirect(w, r, "/desktop?app=virtual-computers", http.StatusFound)
			})
			s.Logger.Info("Virtual Desktop UI enabled at /desktop")

			plansTmpl, plansErr := parseUIPage(uiFS, "plans.html")
			if plansErr != nil {
				s.Logger.Error("Failed to parse plans UI template", "error", plansErr)
			}
			mux.HandleFunc("/plans", func(w http.ResponseWriter, r *http.Request) {
				if plansTmpl == nil {
					http.Error(w, "Plans template error", http.StatusInternalServerError)
					return
				}
				lang := normalizeLang(s.Cfg.Server.UILanguage)
				data := uiTemplateData(lang, "plans")
				if err := executeUIPageTemplate(w, plansTmpl, data); err != nil {
					s.Logger.Error("Failed to execute plans template", "error", err)
					http.Error(w, "Template render error", http.StatusInternalServerError)
				}
			})
			s.Logger.Info("Plans UI enabled at /plans")

			// Mission Control page (legacy v1)
			mux.HandleFunc("/missions", func(w http.ResponseWriter, r *http.Request) {
				http.Redirect(w, r, "/missions/v2", http.StatusMovedPermanently)
			})
			s.Logger.Info("Mission Control UI /missions redirects to /missions/v2")

			// Mission Control V2 page (enhanced with triggers)
			missionV2Tmpl, missionV2Err := parseUIPage(uiFS, "missions_v2.html")
			if missionV2Err != nil {
				s.Logger.Error("Failed to parse mission V2 UI template", "error", missionV2Err)
			}
			mux.HandleFunc("/missions/v2", func(w http.ResponseWriter, r *http.Request) {
				if missionV2Tmpl == nil {
					http.Error(w, "Mission V2 template error", http.StatusInternalServerError)
					return
				}
				lang := normalizeLang(s.Cfg.Server.UILanguage)
				data := uiTemplateData(lang, "missions")
				if err := executeUIPageTemplate(w, missionV2Tmpl, data); err != nil {
					s.Logger.Error("Failed to execute mission V2 template", "error", err)
					http.Error(w, "Template render error", http.StatusInternalServerError)
				}
			})
			s.Logger.Info("Mission Control V2 UI enabled at /missions/v2")

			// Cheat Sheet Editor page
			cheatsheetTmpl, cheatsheetErr := parseUIPage(uiFS, "cheatsheets.html")
			if cheatsheetErr != nil {
				s.Logger.Error("Failed to parse cheatsheet UI template", "error", cheatsheetErr)
			}
			mux.HandleFunc("/cheatsheets", func(w http.ResponseWriter, r *http.Request) {
				if cheatsheetTmpl == nil {
					http.Error(w, "Cheatsheet template error", http.StatusInternalServerError)
					return
				}
				lang := normalizeLang(s.Cfg.Server.UILanguage)
				data := uiTemplateData(lang, "cheatsheets")
				if err := executeUIPageTemplate(w, cheatsheetTmpl, data); err != nil {
					s.Logger.Error("Failed to execute cheatsheet template", "error", err)
					http.Error(w, "Template render error", http.StatusInternalServerError)
				}
			})
			s.Logger.Info("Cheat Sheet Editor UI enabled at /cheatsheets")

			// ── Media View Page (replaces Gallery) ──
			mediaTmpl, mediaTmplErr := parseUIPage(uiFS, "media.html")
			if mediaTmplErr != nil {
				s.Logger.Error("Failed to parse media UI template", "error", mediaTmplErr)
			}
			serveMediaPage := func(w http.ResponseWriter, r *http.Request) {
				if mediaTmpl == nil {
					http.Error(w, "Media template error", http.StatusInternalServerError)
					return
				}
				lang := normalizeLang(s.Cfg.Server.UILanguage)
				data := uiTemplateData(lang, "media")
				if err := executeUIPageTemplate(w, mediaTmpl, data); err != nil {
					s.Logger.Error("Failed to execute media template", "error", err)
					http.Error(w, "Template render error", http.StatusInternalServerError)
				}
			}
			mux.HandleFunc("/media", serveMediaPage)
			// Legacy /gallery redirect for backward compatibility
			mux.HandleFunc("/gallery", func(w http.ResponseWriter, r *http.Request) {
				http.Redirect(w, r, "/media", http.StatusMovedPermanently)
			})
			s.Logger.Info("Media View UI enabled at /media (/gallery redirects here)")

			// ── Knowledge Center Page ──
			knowledgeTmpl, knowledgeTmplErr := parseUIPage(uiFS, "knowledge.html")
			if knowledgeTmplErr != nil {
				s.Logger.Error("Failed to parse knowledge UI template", "error", knowledgeTmplErr)
			}
			mux.HandleFunc("/knowledge", func(w http.ResponseWriter, r *http.Request) {
				if knowledgeTmpl == nil {
					http.Error(w, "Knowledge template error", http.StatusInternalServerError)
					return
				}
				lang := normalizeLang(s.Cfg.Server.UILanguage)
				data := uiTemplateData(lang, "knowledge")
				if err := executeUIPageTemplate(w, knowledgeTmpl, data); err != nil {
					s.Logger.Error("Failed to execute knowledge template", "error", err)
					http.Error(w, "Template render error", http.StatusInternalServerError)
				}
			})
			s.Logger.Info("Knowledge Center UI enabled at /knowledge")

			// ── Containers Page ──
			containersTmpl, containersTmplErr := parseUIPage(uiFS, "containers.html")
			if containersTmplErr != nil {
				s.Logger.Error("Failed to parse containers UI template", "error", containersTmplErr)
			}
			mux.HandleFunc("/containers", func(w http.ResponseWriter, r *http.Request) {
				if containersTmpl == nil {
					http.Error(w, "Containers template error", http.StatusInternalServerError)
					return
				}
				lang := normalizeLang(s.Cfg.Server.UILanguage)
				data := uiTemplateData(lang, "containers")
				if err := executeUIPageTemplate(w, containersTmpl, data); err != nil {
					s.Logger.Error("Failed to execute containers template", "error", err)
					http.Error(w, "Template render error", http.StatusInternalServerError)
				}
			})
			s.Logger.Info("Containers UI enabled at /containers")

			// ── TrueNAS Storage Page ──
			truenasTmpl, truenasTmplErr := parseUIPage(uiFS, "truenas.html")
			if truenasTmplErr != nil {
				s.Logger.Error("Failed to parse TrueNAS UI template", "error", truenasTmplErr)
			}
			mux.HandleFunc("/truenas", func(w http.ResponseWriter, r *http.Request) {
				if truenasTmpl == nil {
					http.Error(w, "TrueNAS template error", http.StatusInternalServerError)
					return
				}
				lang := normalizeLang(s.Cfg.Server.UILanguage)
				data := uiTemplateData(lang, "truenas")
				if err := executeUIPageTemplate(w, truenasTmpl, data); err != nil {
					s.Logger.Error("Failed to execute TrueNAS template", "error", err)
					http.Error(w, "Template render error", http.StatusInternalServerError)
				}
			})
			s.Logger.Info("TrueNAS Storage UI enabled at /truenas")

			// ── Skills Manager Page ──
			skillsTmpl, skillsTmplErr := parseUIPage(uiFS, "skills.html")
			if skillsTmplErr != nil {
				s.Logger.Error("Failed to parse Skills UI template", "error", skillsTmplErr)
			}
			mux.HandleFunc("/skills", func(w http.ResponseWriter, r *http.Request) {
				if skillsTmpl == nil {
					http.Error(w, "Skills template error", http.StatusInternalServerError)
					return
				}
				lang := normalizeLang(s.Cfg.Server.UILanguage)
				data := uiTemplateData(lang, "skills")
				if err := executeUIPageTemplate(w, skillsTmpl, data); err != nil {
					s.Logger.Error("Failed to execute Skills template", "error", err)
					http.Error(w, "Template render error", http.StatusInternalServerError)
				}
			})
			s.Logger.Info("Skills Manager UI enabled at /skills")
		}

		// Invasion Control UI page (always registered — same pattern as /setup)
		invasionTmpl, invasionErr := parseUIPage(uiFS, "invasion_control.html")
		if invasionErr != nil {
			s.Logger.Error("Failed to parse invasion control UI template", "error", invasionErr)
		}
		mux.HandleFunc("/invasion", func(w http.ResponseWriter, r *http.Request) {
			if invasionTmpl == nil {
				http.Error(w, "Invasion Control template error", http.StatusInternalServerError)
				return
			}
			lang := normalizeLang(s.Cfg.Server.UILanguage)
			data := uiTemplateData(lang, "invasion")
			if err := executeUIPageTemplate(w, invasionTmpl, data); err != nil {
				s.Logger.Error("Failed to execute invasion control template", "error", err)
				http.Error(w, "Template render error", http.StatusInternalServerError)
			}
		})
		s.Logger.Info("Invasion Control UI registered at /invasion")

		// Quick Setup wizard page (always available — parsed outside WebConfig guard)
		setupTmpl, setupErr := parseUIPage(uiFS, "setup.html")
		if setupErr != nil {
			s.Logger.Error("Failed to parse setup UI template", "error", setupErr)
		}
		mux.HandleFunc("/setup", func(w http.ResponseWriter, r *http.Request) {
			if setupTmpl == nil {
				http.Error(w, "Setup template error", http.StatusInternalServerError)
				return
			}
			lang := normalizeLang(s.Cfg.Server.UILanguage)
			data := uiTemplateData(lang, "setup")
			if err := executeUIPageTemplate(w, setupTmpl, data); err != nil {
				s.Logger.Error("Failed to execute setup template", "error", err)
				http.Error(w, "Template render error", http.StatusInternalServerError)
			}
		})

		// Auth login / logout pages (registered here so they can use uiFS)
		mux.HandleFunc("/auth/login", func(w http.ResponseWriter, r *http.Request) {
			switch r.Method {
			case http.MethodGet:
				handleAuthLoginPage(s, uiFS)(w, r)
			case http.MethodPost:
				handleAuthLogin(s)(w, r)
			default:
				http.NotFound(w, r)
			}
		})
		mux.HandleFunc("/auth/logout", handleAuthLogout(s))

		// 404 page template
		notFoundTmpl, notFoundErr := parseUIPage(uiFS, "404.html")
		if notFoundErr != nil {
			s.Logger.Error("Failed to parse 404 UI template", "error", notFoundErr)
		}

		staticHandler := versionedUIHandler(uiFS, uiBuildVersion)
		mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Cache-Control", "no-store")
			if r.URL.Path == "/" {
				// Redirect to setup wizard if LLM is not configured (first start)
				s.CfgMu.RLock()
				showSetup := needsSetup(s.Cfg)
				s.CfgMu.RUnlock()

				if showSetup && r.URL.Query().Get("skip_setup") != "1" {
					http.Redirect(w, r, "/setup", http.StatusTemporaryRedirect)
					return
				}

				if tmpl != nil {
					lang := normalizeLang(s.Cfg.Server.UILanguage)
					data := uiTemplateData(lang, "chat")
					setTemplateDataJSON(data, map[string]any{
						"showToolResults":    s.Cfg.Agent.ShowToolResults,
						"debugMode":          agent.GetDebugMode(),
						"personalityEnabled": s.Cfg.Personality.Engine,
					})
					if err := executeUIPageTemplate(w, tmpl, data); err != nil {
						s.Logger.Error("Failed to execute UI template", "error", err)
						http.Error(w, "Template render error", http.StatusInternalServerError)
						return
					}
				} else {
					http.Error(w, "Template error", http.StatusInternalServerError)
				}
				return
			}
			// Serve static assets from embedded UI FS, fall through to 404 for HTML requests
			nfw := &notFoundResponseWriter{ResponseWriter: w, path: r.URL.Path}
			staticHandler.ServeHTTP(nfw, r)
			if nfw.notFound {
				// Static file not found — serve branded 404 page for HTML requests
				accept := r.Header.Get("Accept")
				if strings.Contains(accept, "text/html") && notFoundTmpl != nil {
					w.Header().Set("Content-Type", "text/html; charset=utf-8")
					w.WriteHeader(http.StatusNotFound)
					lang := normalizeLang(s.Cfg.Server.UILanguage)
					data := uiTemplateData(lang, "404")
					if err := executeUIPageTemplate(w, notFoundTmpl, data); err != nil {
						s.Logger.Error("Failed to execute 404 template", "error", err)
					}
				} else {
					http.NotFound(w, r)
				}
			}
		})

	}
	// The media mounts below are authenticated, so each sets a private cache
	// and removes the middleware's no-store Pragma that would contradict it.

	// Serve generated documents from the document_creator output directory
	docDir := s.Cfg.Tools.DocumentCreator.OutputDir
	if docDir == "" {
		docDir = filepath.Join(s.Cfg.Directories.DataDir, "documents")
	}
	os.MkdirAll(docDir, 0755) // ensure directory exists
	docHandler := http.StripPrefix("/files/documents/", http.FileServer(neuteredFileSystem{rootBoundFileSystem(docDir)}))
	mux.HandleFunc("/files/documents/", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Cache-Control", "private, max-age=3600")
		w.Header().Del("Pragma")
		filename := filepath.Base(r.URL.Path)
		// Allow inline display when ?inline=1 is set (e.g. PDF preview)
		if r.URL.Query().Get("inline") == "1" {
			w.Header().Set("Content-Disposition", fmt.Sprintf(`inline; filename="%s"`, filename))
		} else {
			w.Header().Set("Content-Disposition", fmt.Sprintf(`attachment; filename="%s"`, filename))
		}
		setWorkspaceFileResponseHeaders(w, r)
		docHandler.ServeHTTP(w, r)
	})

	// Serve agent audio files from data/audio directory
	audioDir := filepath.Join(s.Cfg.Directories.DataDir, "audio")
	os.MkdirAll(audioDir, 0755) // ensure directory exists
	audioHandler := http.StripPrefix("/files/audio/", http.FileServer(neuteredFileSystem{rootBoundFileSystem(audioDir)}))
	mux.HandleFunc("/files/audio/", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Cache-Control", "private, max-age=86400")
		w.Header().Del("Pragma")
		setWorkspaceFileResponseHeaders(w, r)
		audioHandler.ServeHTTP(w, r)
	})

	// Serve generated images from data directory
	genImgDir := filepath.Join(s.Cfg.Directories.DataDir, "generated_images")
	_ = os.MkdirAll(genImgDir, 0o755)
	genImgHandler := http.StripPrefix("/files/generated_images/", http.FileServer(neuteredFileSystem{rootBoundFileSystem(genImgDir)}))
	mux.HandleFunc("/files/generated_images/", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Cache-Control", "private, max-age=86400")
		w.Header().Del("Pragma")
		setWorkspaceFileResponseHeaders(w, r)
		genImgHandler.ServeHTTP(w, r)
	})

	// Serve generated videos from data directory
	genVideoDir := filepath.Join(s.Cfg.Directories.DataDir, "generated_videos")
	os.MkdirAll(genVideoDir, 0755)
	genVideoHandler := http.StripPrefix("/files/generated_videos/", http.FileServer(neuteredFileSystem{rootBoundFileSystem(genVideoDir)}))
	mux.HandleFunc("/files/generated_videos/", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Cache-Control", "private, max-age=86400")
		w.Header().Del("Pragma")
		setWorkspaceFileResponseHeaders(w, r)
		genVideoHandler.ServeHTTP(w, r)
	})

	// Serve launchpad icons from data directory
	launchpadIconDir := filepath.Join(s.Cfg.Directories.DataDir, "launchpad_icons")
	os.MkdirAll(launchpadIconDir, 0755)
	launchpadIconHandler := http.StripPrefix("/files/launchpad_icons/", http.FileServer(neuteredFileSystem{rootBoundFileSystem(launchpadIconDir)}))
	mux.HandleFunc("/files/launchpad_icons/", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Cache-Control", "private, max-age=86400")
		w.Header().Del("Pragma")
		setWorkspaceFileResponseHeaders(w, r)
		launchpadIconHandler.ServeHTTP(w, r)
	})

	// Serve stored Frigate snapshots, frames, and clips from data/frigate_media.
	frigateMediaDir := filepath.Join(s.Cfg.Directories.DataDir, "frigate_media")
	os.MkdirAll(frigateMediaDir, 0755)
	frigateMediaHandler := http.StripPrefix("/files/frigate_media/", http.FileServer(neuteredFileSystem{rootBoundFileSystem(frigateMediaDir)}))
	mux.HandleFunc("/files/frigate_media/", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Cache-Control", "private, max-age=86400")
		w.Header().Del("Pragma")
		setWorkspaceFileResponseHeaders(w, r)
		frigateMediaHandler.ServeHTTP(w, r)
	})

	// Serve only stored go2rtc snapshots; the adjacent sidecar config is never web-accessible.
	go2RTCMediaDir := filepath.Join(s.Cfg.Directories.DataDir, "go2rtc", "snapshots")
	os.MkdirAll(go2RTCMediaDir, 0750)
	go2RTCMediaHandler := http.StripPrefix("/files/go2rtc/snapshots/", http.FileServer(neuteredFileSystem{rootBoundFileSystem(go2RTCMediaDir)}))
	mux.HandleFunc("/files/go2rtc/snapshots/", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Cache-Control", "private, max-age=60")
		w.Header().Del("Pragma")
		setWorkspaceFileResponseHeaders(w, r)
		go2RTCMediaHandler.ServeHTTP(w, r)
	})

	// Serve stored 3D printer snapshots from data/3d_printer_media.
	threeDPrinterMediaDir := filepath.Join(s.Cfg.Directories.DataDir, "3d_printer_media")
	os.MkdirAll(threeDPrinterMediaDir, 0755)
	threeDPrinterMediaHandler := http.StripPrefix("/files/3d_printer_media/", http.FileServer(neuteredFileSystem{rootBoundFileSystem(threeDPrinterMediaDir)}))
	mux.HandleFunc("/files/3d_printer_media/", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Cache-Control", "private, max-age=86400")
		w.Header().Del("Pragma")
		setWorkspaceFileResponseHeaders(w, r)
		threeDPrinterMediaHandler.ServeHTTP(w, r)
	})

	// Serve yt-dlp downloads from the configured video_download directory
	downloadsDir, err := tools.ResolveVideoDownloadDir(s.Cfg)
	if err != nil {
		downloadsDir = filepath.Join(s.Cfg.Directories.DataDir, "downloads")
	}
	os.MkdirAll(downloadsDir, 0755)
	downloadsHandler := http.StripPrefix("/files/downloads/", http.FileServer(neuteredFileSystem{rootBoundFileSystem(downloadsDir)}))
	mux.HandleFunc("/files/downloads/", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Cache-Control", "private, max-age=86400")
		w.Header().Del("Pragma")
		setWorkspaceFileResponseHeaders(w, r)
		downloadsHandler.ServeHTTP(w, r)
	})

	// Serve static files securely from the workspace directory
	desktopDir := s.Cfg.VirtualDesktop.WorkspaceDir
	if strings.TrimSpace(desktopDir) == "" {
		desktopDir = filepath.Join(s.Cfg.Directories.WorkspaceDir, "virtual_desktop")
	}
	os.MkdirAll(desktopDir, 0755)
	desktopFileHandler := http.StripPrefix("/files/desktop/", http.FileServer(neuteredFileSystem{rootBoundFileSystem(desktopDir)}))
	mux.HandleFunc("/files/desktop/", func(w http.ResponseWriter, r *http.Request) {
		if !s.Cfg.VirtualDesktop.Enabled {
			http.NotFound(w, r)
			return
		}
		ticketRequest, ok := s.desktopAppTicketAccess(w, r)
		r = ticketRequest
		if !ok && !requireDesktopPermission(s, w, r, desktopScopeRead) {
			s.Logger.Warn("unauthorized access attempt to desktop files", "path", r.URL.Path, "remote_addr", r.RemoteAddr)
			return
		}
		relPath, err := normalizeDesktopEmbedPath(strings.TrimPrefix(r.URL.Path, "/files/desktop/"))
		if err != nil {
			http.NotFound(w, r)
			return
		}
		if svc, _, svcErr := s.getDesktopService(r.Context()); svcErr != nil {
			s.Logger.Warn("desktop service unavailable for file integrity check", "path", r.URL.Path, "error", svcErr)
			http.NotFound(w, r)
			return
		} else if ok, reason, verifyErr := svc.VerifyGeneratedAssetIntegrity(r.Context(), relPath); verifyErr != nil {
			s.Logger.Warn("desktop file integrity check failed", "path", r.URL.Path, "error", verifyErr)
			http.NotFound(w, r)
			return
		} else if !ok {
			http.Error(w, fmt.Sprintf("desktop asset integrity check failed: %s", reason), http.StatusConflict)
			return
		}
		setDesktopFileResponseHeaders(w, r)
		if serveDesktopWidgetAutoResizeHTML(w, r, desktopDir, s.Cfg) {
			return
		}
		if serveDesktopExactIndexFile(w, r, desktopDir, s.Cfg) {
			return
		}
		desktopFileHandler.ServeHTTP(w, r)
	})

	fsHandler := http.StripPrefix("/files/", http.FileServer(neuteredFileSystem{rootBoundFileSystem(s.Cfg.Directories.WorkspaceDir)}))
	mux.HandleFunc("/files/", func(w http.ResponseWriter, r *http.Request) {
		setWorkspaceFileResponseHeaders(w, r)
		fsHandler.ServeHTTP(w, r)
	})

	// Serve TTS audio files from data/tts/ on the main server
	ttsDir := tools.TTSAudioDir(s.Cfg.Directories.DataDir)
	os.MkdirAll(ttsDir, 0755)
	mainCastTicket := s.Cfg == nil || !s.Cfg.Auth.Enabled
	mainTTSHandler := castMediaAssetHandler(ttsDir, "/tts/", mainCastTicket)
	mux.HandleFunc("/tts/", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", chatVoiceAudioMIMEType(r.URL.Path))
		mainTTSHandler.ServeHTTP(w, r)
	})

	// Serve local media files prepared for Chromecast playback.
	castMediaDir := tools.CastMediaDir(s.Cfg.Directories.DataDir)
	os.MkdirAll(castMediaDir, 0755)
	if err := tools.PruneExpiredCastMedia(castMediaDir, time.Now()); err != nil && s.Logger != nil {
		s.Logger.Warn("prune expired cast media", "error", err)
	}
	mainCastMediaHandler := castMediaAssetHandler(castMediaDir, "/cast-media/", mainCastTicket)
	mux.HandleFunc("/cast-media/", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", castMediaContentType(r.URL.Path))
		mainCastMediaHandler.ServeHTTP(w, r)
	})

	// Phase X: Dedicated TTS Server for Chromecast
	// Declared outside the if-block so the graceful shutdown goroutine can close it.
	var ttsServer *http.Server
	if s.Cfg.Chromecast.Enabled && s.Cfg.Chromecast.TTSPort > 0 {
		ccTTSDir := tools.TTSAudioDir(s.Cfg.Directories.DataDir)
		ccCastMediaDir := tools.CastMediaDir(s.Cfg.Directories.DataDir)
		os.MkdirAll(ccCastMediaDir, 0755)
		ttsMux := http.NewServeMux()
		ttsFsHandler := castMediaAssetHandler(ccTTSDir, "/tts/", true)
		ttsMux.HandleFunc("/tts/", func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Content-Type", chatVoiceAudioMIMEType(r.URL.Path))
			ttsFsHandler.ServeHTTP(w, r)
		})
		castMediaFsHandler := castMediaAssetHandler(ccCastMediaDir, "/cast-media/", true)
		ttsMux.HandleFunc("/cast-media/", func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Content-Type", castMediaContentType(r.URL.Path))
			castMediaFsHandler.ServeHTTP(w, r)
		})

		ttsHost := chromecastMediaServerBindHost(s.Cfg.Server.Host)
		ttsServer = &http.Server{
			Addr:              fmt.Sprintf("%s:%d", ttsHost, s.Cfg.Chromecast.TTSPort),
			Handler:           s.trackHTTP(httpstream.WithWriteTimeout(ttsMux, 30*time.Second)),
			ReadHeaderTimeout: 5 * time.Second,
			ReadTimeout:       15 * time.Second,
			IdleTimeout:       30 * time.Second,
			WriteTimeout:      30 * time.Second,
			MaxHeaderBytes:    16 << 10,
		}

		go func() {
			defer func() {
				if r := recover(); r != nil {
					s.Logger.Error("[TTS Server] Goroutine panic recovered", "error", r)
				}
			}()
			s.Logger.Info("Starting Dedicated TTS Server", "host", ttsHost, "port", s.Cfg.Chromecast.TTSPort)
			if err := ttsServer.ListenAndServe(); err != nil && err != http.ErrServerClosed {
				s.Logger.Warn("Dedicated TTS Server failed (Chromecast audio will not be available)", "error", err)
			}
		}()
	}

	return ttsServer, nil
}

// executeUIPageTemplate renders a UI page into a buffer and only then writes it
// with an explicit text/html Content-Type. Rendering first lets callers still
// answer a template error with a clean 500 (nothing has been written yet), and
// the explicit type keeps content sniffing (and the gzip middleware) from
// misclassifying pages that start with whitespace-only template output.
func executeUIPageTemplate(w http.ResponseWriter, tmpl *template.Template, data any) error {
	var buf bytes.Buffer
	if err := tmpl.Execute(&buf, data); err != nil {
		return err
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	_, err := w.Write(buf.Bytes())
	return err
}
