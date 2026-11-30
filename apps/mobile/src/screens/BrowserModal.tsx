import { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  FlatList,
  Keyboard,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { WebView } from "react-native-webview";
import Constants from "expo-constants";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { C, R } from "../theme";
import { Badge, IconButton, type IconName } from "../components/ui";
import { FALLBACK_CONFIG, loadConfig, type SiteInfo } from "../core/api";
import { useT } from "../i18n";
import type { PickOutcome } from "../core/pick";

export type DetectedMedia = {
  url: string;
  kind: "hls" | "mp4" | "webm" | "video" | "youtube" | "vimeo" | "twitch" | "kick" | "archive" | "tiktok" | "instagram" | "x" | "facebook" | "blocked";
  page: string;
  title: string;
  how: string;
  duration?: number;
  /** same video, whatever address it came with (a TikTok video from the feed and from its own page) */
  key?: string;
  /** when it was found: newer first among equals */
  at?: number;
  /** a live stream (Twitch channel, Kick channel): everyone watches live */
  live?: boolean;
  /** the title is only the page's (a feed's "Reddit – …"): a real one (the post's) replaces it */
  weak?: boolean;
};

/**
 * Injected into pages of supported sites (before content loads, so fetch/XHR hooks catch the first manifest request).
 * Plain ES5 source (String.raw: no back-ticks, no dollar-brace inside). It reports:
 *   media  a video file the page plays: <video>/<source>, fetch(), XMLHttpRequest, Resource Timing. Segments are
 *          ignored; blob:/MediaSource players are reported as "blocked" (not shareable).
 *   nav    the page's address after it changed without a page load (sites that are single-page apps: TikTok, YouTube)
 *   item   a video of a feed: TikTok (from the site's own data: its API answers and the data in the page, the links
 *          on screen, the video playing right now) and X (the posts on screen that hold a video, the one playing now).
 *          The room plays TikTok in its official player and an X post's video file (found by the server), in sync.
 * Kick's player loads its stream inside a worker, where none of this can look: on a Kick page the address its player
 * gets (a live channel's, a recording's, a clip's) is asked from Kick's own API (same origin, the person's session).
 * Kick's other videos (the home page's 10-second previews) are never reported.
 *   item   also Reddit: the posts on screen with a Reddit video give their title (the feed's page title is the site's).
 * Sites whose page itself is offered (YouTube, Vimeo, Twitch, Facebook, Instagram, X) get no fetch / XHR hooks at all:
 * nothing there is read from the network, and their pages run exactly as in a browser.
 */
const DETECTOR = String.raw`(function(){
if(window.__nxDetector)return;window.__nxDetector=true;
var seen={},top=window.top===window;
var host=location.hostname.replace(/^(www|m|mobile)\./,''),tiktok=host==='tiktok.com',xsite=host==='x.com'||host==='twitter.com';
var reddit=host==='reddit.com'||/\.reddit\.com$/.test(host),kick=host==='kick.com';
var official=/(^|\.)(youtube\.com|youtu\.be|youtube-nocookie\.com|vimeo\.com|twitch\.tv|facebook\.com|instagram\.com|x\.com|twitter\.com)$/.test(location.hostname);
var hook=!official&&!kick;
var RX=/\.(m3u8|mp4|webm|mov|m4v)(\?|#|$)/i;
var SKIP=/(\.ts|\.m4s|\.aac|\.vtt|\.jpg|\.png)(\?|#|$)|\/init\.mp4|segment|\/seg-|\/frag/i;
var API=/\/api\//;
function post(o){try{window.ReactNativeWebView.postMessage(JSON.stringify(o))}catch(e){}}
function report(url,how,extra){
  try{
    if(!url||typeof url!=='string')return;
    if(url.indexOf('blob:')===0||url.indexOf('mediasource:')===0){
      var k='blob:'+location.host+location.pathname; if(seen[k])return; seen[k]=1;
      post({t:'media',url:url,how:'blob',page:location.href,title:document.title,blocked:true});return;
    }
    if(url.indexOf('data:')===0)return;
    var abs=new URL(url,location.href).href; if(seen[abs])return; seen[abs]=1;
    var o={t:'media',url:abs,how:how,page:location.href,title:document.title};
    if(extra)for(var x in extra)o[x]=extra[x];
    post(o);
  }catch(e){}
}
function check(u,how){if(typeof u==='string'&&RX.test(u)&&!SKIP.test(u))report(u,how);}
var items={},nItems=0,lastCur='';
function item(id,author,desc,current,site){
  id=String(id||'');site=site||'tiktok';
  if(!/^\d{15,21}$/.test(id))return;
  author=typeof author==='string'&&/^[\w.-]{1,40}$/.test(author)?author:'';
  if(current){if(lastCur===site+id)return;lastCur=site+id;}
  else{if(items[site+id])return;items[site+id]=1;if(++nItems>80)return;}
  post({t:'item',site:site,id:id,author:author,title:typeof desc==='string'?desc.replace(/\s+/g,' ').trim().slice(0,120):'',page:location.href,current:!!current});
}
function walk(o,depth,b){
  if(!o||typeof o!=='object'||depth>40||b.n--<=0)return;
  if(Object.prototype.toString.call(o)==='[object Array]'){for(var i=0;i<o.length;i++)walk(o[i],depth+1,b);return;}
  var id=o.id||o.aweme_id||o.itemId;
  if((typeof id==='string'||typeof id==='number')&&o.video&&typeof o.video==='object'){
    var a=o.author;item(id,a&&typeof a==='object'?(a.uniqueId||a.unique_id):a,o.desc||o.title||'');
  }
  for(var k in o){if(Object.prototype.hasOwnProperty.call(o,k)){var v=o[k];if(v&&typeof v==='object')walk(v,depth+1,b);}}
}
function scanJson(text){
  if(typeof text!=='string'||text.length<2||text.length>8000000)return;
  try{walk(JSON.parse(text),0,{n:60000});}catch(e){}
}
var of=null;
if(hook){
try{of=window.fetch;if(of){window.fetch=function(i){
  var u=typeof i==='string'?i:(i&&i.url);
  try{check(u,'fetch')}catch(e){}
  var p=of.apply(this,arguments);
  if(tiktok&&typeof u==='string'&&API.test(u)){try{p.then(function(r){try{r.clone().text().then(scanJson,function(){})}catch(e){}},function(){})}catch(e){}}
  return p;
}}}catch(e){}
try{var XP=XMLHttpRequest.prototype,oo=XP.open,os=XP.send;
XP.open=function(m,u){try{this.__nxu=String(u);check(this.__nxu,'xhr')}catch(e){}return oo.apply(this,arguments)};
XP.send=function(){
  try{var x=this;if(tiktok&&API.test(x.__nxu||''))x.addEventListener('load',function(){
    try{if(!x.responseType||x.responseType==='text')scanJson(x.responseText);else if(x.responseType==='json')walk(x.response,0,{n:60000});}catch(e){}
  });}catch(e){}
  return os.apply(this,arguments);
};}catch(e){}
try{new PerformanceObserver(function(l){l.getEntries().forEach(function(en){check(en.name,'net')})}).observe({type:'resource',buffered:true})}catch(e){}
}
function scan(){
  if(!hook)return;
  try{
    var vs=document.querySelectorAll('video');
    for(var i=0;i<vs.length;i++){
      var v=vs[i],s=v.currentSrc||v.src;
      if(s)report(s,'video',{duration:isFinite(v.duration)?v.duration:0});
      var ss=v.querySelectorAll('source');for(var j=0;j<ss.length;j++){if(ss[j].src)report(ss[j].src,'source')}
    }
  }catch(e){}
}
var pageData=false,VID=/\/@([\w.-]{1,40})\/video\/(\d{15,21})/;
function scanTikTok(){
  if(!tiktok)return;
  try{
    if(!pageData){
      var sd=document.getElementById('__UNIVERSAL_DATA_FOR_REHYDRATION__')||document.getElementById('SIGI_STATE')||document.getElementById('__NEXT_DATA__');
      if(sd&&sd.textContent){pageData=true;scanJson(sd.textContent);}
    }
    var vh=window.innerHeight||800,as=document.querySelectorAll('a[href*="/video/"]');
    for(var i=0;i<as.length&&i<200;i++){
      var m=(as[i].getAttribute('href')||'').match(VID);if(!m)continue;
      var r=as[i].getBoundingClientRect();
      if(r.bottom>0&&r.top<vh)item(m[2],m[1],as[i].getAttribute('title')||'');
    }
    var vs=document.querySelectorAll('video'),best=null,score=0;
    for(var j=0;j<vs.length;j++){
      var v=vs[j],vr=v.getBoundingClientRect(),vis=Math.max(0,Math.min(vr.bottom,vh)-Math.max(vr.top,0));
      if(!v.paused&&v.readyState>=2)vis+=vh;
      if(vis>score){score=vis;best=v;}
    }
    for(var el=best,d=0;el&&d<12;el=el.parentElement,d++){
      var idm=(el.id||'').match(/(\d{15,21})/);
      if(!idm&&el.attributes){for(var ai=0;ai<el.attributes.length&&!idm;ai++){var an=el.attributes[ai].name;if(an==='class'||an==='style'||an==='src')continue;idm=String(el.attributes[ai].value).match(/(?:^|\D)([67]\d{18})(?:\D|$)/);}}
      if(idm){item(idm[1],'','',true);return;}
      if(d<=4&&el.querySelector){var a=el.querySelector('a[href*="/video/"]'),hm=a&&(a.getAttribute('href')||'').match(VID);if(hm){item(hm[2],hm[1],'',true);return;}}
    }
  }catch(e){}
}
var XS=/^\/([A-Za-z0-9_]{1,15})\/status\/(\d{15,21})(?:\/|$)/;
function xPost(art){
  try{
    var as=art.querySelectorAll('a[href*="/status/"]');
    for(var i=0;i<as.length;i++){
      var m=(as[i].getAttribute('href')||'').match(XS);
      if(m&&as[i].querySelector('time'))return m;
    }
    for(var j=0;j<as.length;j++){var n=(as[j].getAttribute('href')||'').match(XS);if(n)return n;}
  }catch(e){}
  return null;
}
function scanX(){
  if(!xsite)return;
  try{
    var vh=window.innerHeight||800,vs=document.querySelectorAll('video');
    for(var i=0;i<vs.length&&i<40;i++){
      var v=vs[i],art=v.closest&&v.closest('article');
      if(!art)continue;
      var r=art.getBoundingClientRect();
      if(r.bottom<=0||r.top>=vh)continue;
      var m=xPost(art);if(!m)continue;
      var tx=art.querySelector('[data-testid="tweetText"]');
      var desc=tx?tx.textContent:'';
      item(m[2],m[1],desc,false,'x');
      if(!v.paused&&v.readyState>=2)item(m[2],m[1],desc,true,'x');
    }
  }catch(e){}
}
var ritems={};
function scanReddit(){
  if(!reddit)return;
  try{
    var vh=window.innerHeight||800,ps=document.querySelectorAll('shreddit-post');
    for(var i=0;i<ps.length&&i<60;i++){
      var p=ps[i],pl=p.querySelector('shreddit-player-2,shreddit-player');
      var src=(pl&&pl.getAttribute('src'))||'',m=(src+' '+(p.getAttribute('content-href')||'')).match(/v\.redd\.it\/([a-z0-9]{5,20})/i);
      if(!m)continue;
      var r=p.getBoundingClientRect();if(r.bottom<=0||r.top>=vh)continue;
      var id=m[1].toLowerCase(),t=(p.getAttribute('post-title')||'').replace(/\s+/g,' ').trim().slice(0,120),perm=p.getAttribute('permalink')||'';
      if(ritems[id]===t+src)continue;ritems[id]=t+src;
      post({t:'item',site:'reddit',id:id,title:t,src:/^https:\/\/[\w.]*v\.redd\.it\//.test(src)?src:'',page:/^\/r\//.test(perm)?location.origin+perm:location.href,current:false});
    }
  }catch(e){}
}
function api(u,pick,how){
  try{
    (of||window.fetch).call(window,u,{credentials:'include',headers:{accept:'application/json'}})
      .then(function(r){return r.ok?r.json():null})
      .then(function(j){
        var v=null;try{v=j&&pick(j)}catch(e){}
        if(v&&typeof v==='object'&&typeof v.url==='string'&&/^https?:/.test(v.url))report(v.url,how,{title:String(v.title||''),name:String(v.name||''),live:!!v.live});
        else if(typeof v==='string'&&/^https?:/.test(v))report(v,how);
      })
      .catch(function(){});
  }catch(e){}
}
var KSKIP={browse:1,categories:1,category:1,following:1,dashboard:1,search:1,settings:1,login:1,signup:1,auth:1,api:1,popout:1,
transactions:1,subscriptions:1,messages:1,help:1,about:1,'terms-of-service':1,'privacy-policy':1,'community-guidelines':1,
'dmca-policy':1,careers:1,leaderboards:1,emotes:1,store:1,download:1,apps:1,mobile:1,contact:1,partners:1,security:1,video:1,videos:1,clips:1};
function extract(){
  try{
    if(host!=='kick.com')return;
    var p=location.pathname,m;
    if((m=p.match(/\/videos?\/([0-9a-f-]{36})/i)))api('/api/v1/video/'+m[1],function(j){
      var ls=j.livestream||{},ch=ls.channel||{},u=ch.user||{};
      return {url:j.source,title:ls.session_title||'',name:u.username||ch.slug||''};
    },'kick');
    else if((m=location.search.match(/[?&]clip=(clip_[\w-]+)/)||p.match(/\/clips?\/(clip_[\w-]+)/)))
      api('/api/v2/clips/'+m[1],function(j){var c=j.clip||{},ch=c.channel||{};return {url:c.clip_url||c.video_url,title:c.title||'',name:ch.username||ch.slug||''};},'kick');
    else if((m=p.match(/^\/([\w-]{3,40})\/?$/))&&!KSKIP[m[1].toLowerCase()]){
      var slug=m[1];
      api('/api/v2/channels/'+slug,function(j){
        if(!j.livestream)return null;
        return {url:j.playback_url,title:j.livestream.session_title||'',name:(j.user&&j.user.username)||slug,live:true};
      },'kick');
    }
  }catch(e){}
}
// A link the person copies or shares on the page (TikTok's Share -> Copy link, any site's share button): reported,
// the app adds it as the video on screen when it is one. Nothing is read from the clipboard; only what the page writes.
var lastCopy='';
function copied(text,how){
  try{
    var m=typeof text==='string'&&text.match(/https?:\/\/[^\s"'<>]+/);
    if(!m||m[0]===lastCopy)return;
    lastCopy=m[0];setTimeout(function(){lastCopy=''},1500);
    post({t:'copied',url:m[0],how:how,page:location.href,title:document.title});
  }catch(e){}
}
try{var cb=navigator.clipboard;if(cb&&cb.writeText&&!cb.__nx){var ow=cb.writeText;cb.writeText=function(x){copied(String(x),'clipboard');return ow.apply(cb,arguments)};cb.__nx=1;}}catch(e){}
try{var DT=window.DataTransfer&&DataTransfer.prototype,osd=DT&&DT.setData;if(osd)DT.setData=function(ty,v){try{if(/text/i.test(String(ty)))copied(String(v),'copy')}catch(e){}return osd.apply(this,arguments)};}catch(e){}
document.addEventListener('copy',function(){
  try{
    var a=document.activeElement,s='';
    if(a&&(a.tagName==='TEXTAREA'||a.tagName==='INPUT')&&typeof a.selectionStart==='number')s=String(a.value||'').substring(a.selectionStart,a.selectionEnd);
    if(!s&&window.getSelection)s=String(window.getSelection());
    copied(s,'copy');
  }catch(e){}
},true);
// Share buttons: the shared link is taken (Android's WebView has no share sheet of its own).
try{Object.defineProperty(navigator,'share',{configurable:true,value:function(d){copied(String((d&&(d.url||d.text))||''),'share');return Promise.resolve();}});
Object.defineProperty(navigator,'canShare',{configurable:true,value:function(){return true}});}catch(e){}
var lastHref='',lastTitle='';
function nav(){
  if(!top)return;
  if(location.href!==lastHref){lastHref=location.href;lastTitle=document.title;post({t:'nav',url:lastHref,title:lastTitle});extract();}
  else if(document.title!==lastTitle){lastTitle=document.title;post({t:'nav',url:lastHref,title:lastTitle});}
}
try{['pushState','replaceState'].forEach(function(k){var o=history[k];if(!o)return;history[k]=function(){var r=o.apply(this,arguments);setTimeout(nav,0);return r;};});
window.addEventListener('popstate',function(){setTimeout(nav,0)});}catch(e){}
function tick(){if(window.__nxHidden)return;scan();scanTikTok();scanX();scanReddit();nav();}
document.addEventListener('play',function(e){if(e.target&&e.target.tagName==='VIDEO'){scan();scanTikTok();scanX();scanReddit();}},true);
document.addEventListener('DOMContentLoaded',tick);
setInterval(tick,1500);
})();true;`;

const APP_VERSION = Constants.expoConfig?.version ?? "";

const YT_RE = /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|live\/)|youtu\.be\/)([\w-]{11})/;
// Sites with an official player in the room: the page itself is offered (the server turns it into that player).
const VIMEO_RE = /^https?:\/\/(?:www\.|player\.)?vimeo\.com\/(?:video\/|channels\/[\w-]+\/|groups\/[\w-]+\/videos\/|album\/\d+\/video\/|showcase\/\d+\/video\/)?(\d{6,12})(?:\/([0-9a-f]{6,16}))?\/?(?:[?#]|$)/i;
const TWITCH_LIVE_RE = /^https?:\/\/(?:www\.|m\.)?twitch\.tv\/([A-Za-z0-9][A-Za-z0-9_]{2,24})\/?(?:[?#]|$)/i;
const TWITCH_PAGES = new Set(["directory", "videos", "settings", "downloads", "search", "subscriptions", "wallet", "turbo", "store", "jobs",
  "privacy", "legal", "about", "friends", "inventory", "drops", "prime", "team", "teams", "user", "collections", "popout", "moderator",
  "embed", "login", "signup", "following", "broadcast", "partner", "creatorcamp", "bits", "payments", "messages", "activate",
  "annual-recap", "events", "clips", "category", "security", "safety", "ads", "p"]);
const TWITCH_VOD_RE = /^https?:\/\/(?:www\.|m\.)?twitch\.tv\/(?:videos|[A-Za-z0-9_]{3,25}\/(?:v|video))\/(\d{6,12})\/?(?:[?#]|$)/i;
const ARCHIVE_RE = /^https?:\/\/(?:www\.)?archive\.org\/details\/([A-Za-z0-9][A-Za-z0-9._-]{0,99})(?:[/?#]|$)/i;
// src2: TikTok / Facebook posts: the page address is offered; the room plays it in the official embed.
const TIKTOK_RE = /^https?:\/\/(?:www\.|m\.)?tiktok\.com\/(?:@[\w.-]+\/video\/|v\/)(\d{15,21})/i;
// TikTok's short share links (Share -> Copy link): the server finds the video through TikTok's oEmbed.
const TIKTOK_SHORT = /^https?:\/\/(?:(?:vm|vt)\.tiktok\.com\/|(?:www\.|m\.)?tiktok\.com\/t\/)([A-Za-z0-9]{5,20})\/?(?:[?#]|$)/i;
const X_RE = /^https?:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\/(?:([A-Za-z0-9_]{1,15})|i(?:\/web)?)\/status(?:es)?\/(\d{15,21})(?:[/?#]|$)/i;
const IG_RE = /^https?:\/\/(?:www\.|m\.)?instagram\.com\/(?:[\w.]{1,30}\/)?(p|reels?|tv)\/([A-Za-z0-9_-]{5,40})(?:[/?#]|$)/i;
const FB_RE = /^https?:\/\/(?:www\.|m\.|web\.)?facebook\.com\/(?:watch\/?\?(?:.*&)?v=(\d{6,20})|[\w.-]+\/videos\/(?:[\w.-]+\/)?(\d{6,20})|reel\/(\d{6,20}))/i;
// Sites whose page (or post) is offered, never a file the page loads: the server turns the page into the room's video,
// exactly as it does for a link pasted on the web. YouTube, TikTok, Facebook, Twitch play in their official players;
// an X post's video file is found by the server. On Kick and Reddit the file the page plays is offered (their sites
// may refuse our server, the page in the app never), and everyone, on the web too, watches it in Nexora's player.
const OFFICIAL_HOSTS = ["youtube.com", "youtu.be", "youtube-nocookie.com", "vimeo.com", "twitch.tv", "tiktok.com", "facebook.com", "fb.watch",
  "instagram.com", "x.com", "twitter.com", "twimg.com"];
export const isOfficialHost = (host: string) => OFFICIAL_HOSTS.some((d) => host === d || host.endsWith(`.${d}`));
// Pieces of a stream with sound only or picture only (audio playlists, DASH files): the page's main playlist, which
// carries both, is offered instead.
const PARTIAL = /\/(?:mp4a|audio)[^/?#]*\/|hls_audio|dash_audio|[_-]audio[_-]?only|v\.redd\.it\/[^?#]*\/dash_/i;
export const isPartialStream = (url: string) => PARTIAL.test(url);
const HLS_VARIANT = /\/(?:avc1|hevc|hvc1)\/|\/\d{3,4}x\d{3,4}\/|chunklist|hls_\d{3,4}\.m3u8|\/v1\/playlist\/|[_/]\d{3,4}p\d*(?:\.m3u8|\/)/i;
const HLS_MASTER = /master|playlist|index|manifest|\/pl\/[\w-]+\.m3u8/i;
const PAGE_KINDS = new Set<DetectedMedia["kind"]>(["youtube", "vimeo", "twitch", "archive", "tiktok", "facebook", "x", "instagram"]);

/** The room's address of a TikTok video: its own page when the author is known, else TikTok's embed address. */
export function tiktokItem(id: string, author: string, title: string, page: string, current: boolean): DetectedMedia | null {
  if (!/^\d{15,21}$/.test(id)) return null;
  const who = /^[\w.-]{1,40}$/.test(author) ? author : "";
  return {
    url: who ? `https://www.tiktok.com/@${who}/video/${id}` : `https://www.tiktok.com/embed/v2/${id}`,
    kind: "tiktok", page, title: title.slice(0, 120) || (who ? `@${who}` : "TikTok"), how: current ? "current" : "feed", key: `tiktok:${id}`,
  };
}

/** The room's address of an X post (its video is found by the server). */
export function xItem(id: string, author: string, title: string, page: string, current: boolean): DetectedMedia | null {
  if (!/^\d{15,21}$/.test(id)) return null;
  const who = /^[A-Za-z0-9_]{1,15}$/.test(author) ? author : "";
  return {
    url: who ? `https://x.com/${who}/status/${id}` : `https://x.com/i/status/${id}`,
    kind: "x", page, title: title.slice(0, 120) || (who ? `@${who}` : "X"), how: current ? "current" : "feed", key: `x:${id}`,
  };
}

/** The page being viewed, when it is a video of a site with an official player (or an Internet Archive item). */
export function pageOffer(url: string, title: string, fallbackTitle: string): DetectedMedia | null {
  const yt = url.match(YT_RE);
  // A Short keeps its Shorts address: the room shows it in a tall (vertical) picture.
  if (yt) {
    const short = /youtube\.com\/shorts\//i.test(url);
    return { url: short ? `https://www.youtube.com/shorts/${yt[1]}` : `https://www.youtube.com/watch?v=${yt[1]}`, kind: "youtube", page: url, title: title || fallbackTitle, how: "page" };
  }
  const vm = url.match(VIMEO_RE);
  if (vm) return { url: `https://vimeo.com/${vm[1]}${vm[2] ? `/${vm[2]}` : ""}`, kind: "vimeo", page: url, title: title || "Vimeo", how: "page" };
  const tv = url.match(TWITCH_VOD_RE);
  if (tv) return { url: `https://www.twitch.tv/videos/${tv[1]}`, kind: "twitch", page: url, title: title || "Twitch", how: "page" };
  const tl = url.match(TWITCH_LIVE_RE);
  if (tl && !TWITCH_PAGES.has(tl[1].toLowerCase())) {
    // A live channel: everyone watches live in Twitch's player, the room follows play / pause. Its name as Twitch writes
    // it ("PoineMaia - Twitch"); the address has it in small letters and the page's title is often just "Twitch".
    const shown = title.replace(/\s*[-–|·]\s*Twitch\s*$/i, "").trim();
    const name = shown.toLowerCase() === tl[1].toLowerCase() ? shown : tl[1];
    return { url: `https://www.twitch.tv/${name}`, kind: "twitch", page: url, title: `${name} · Twitch`, how: "page", key: `twitch:${tl[1].toLowerCase()}`, live: true };
  }
  // Instagram (1.8.6, beta): the post or reel on screen; every phone in the room then opens Instagram's official embed
  // page in the app's own page player (ServicePlayer), kept in sync by the room. Kick and Reddit: the file their page
  // plays is offered.
  const ig = url.match(IG_RE);
  if (ig) {
    const seg = /^reels?$/i.test(ig[1]) ? "reel" : "p";
    return { url: `https://www.instagram.com/${seg}/${ig[2]}/`, kind: "instagram", page: url, title: title.replace(/\s*[•|·-]\s*Instagram\s*$/i, "").trim().slice(0, 120) || "Instagram", how: "page", key: `instagram:${ig[2]}` };
  }
  const xm = url.match(X_RE);
  if (xm) return { ...xItem(xm[2], xm[1] || "", title.replace(/\s*\/\s*X\s*$/, ""), url, false)!, how: "page" };
  const tt = url.match(TIKTOK_RE);
  if (tt) return { url: url.split(/[?#]/)[0], kind: "tiktok", page: url, title: title || "TikTok", how: "page", key: `tiktok:${tt[1]}` };
  const fb = url.match(FB_RE);
  if (fb) return { url: fb[1] ? `https://www.facebook.com/watch/?v=${fb[1]}` : url.split(/[?#]/)[0], kind: "facebook", page: url, title: title || "Facebook", how: "page" };
  const ia = url.match(ARCHIVE_RE);
  if (ia) return { url: `https://archive.org/details/${ia[1]}`, kind: "archive", page: url, title: title || "Internet Archive", how: "page" };
  return null;
}
const MAX_ITEMS = 20;

/** A link the person copied or shared on a page (Share -> Copy link): the video it points to, or null. */
export function copiedOffer(raw: string, title: string, page: string, fallbackTitle: string): DetectedMedia | null {
  const url = raw.trim().replace(/[)\].,;!]+$/, "");
  const offer = pageOffer(url, title, fallbackTitle);
  if (offer) return { ...offer, page, how: "copied", weak: offer.kind === "tiktok" ? true : offer.weak };
  const s = url.match(TIKTOK_SHORT);
  if (s) return { url: url.split(/[?#]/)[0], kind: "tiktok", page, title: "TikTok", how: "copied", key: `tiktok:short:${s[1]}`, weak: true };
  return null;
}

// Reddit's player loads one video as many files (the main playlist, each quality's playlist, picture-only and
// sound-only files). One row per video: its main playlist (picture and sound), with the post's title when known.
const REDDIT_FILE = /^(https:\/\/(?:[\w-]+\.)?v\.redd\.it\/([a-z0-9]{5,20})\/)([^?#]*)(\?[^#]*)?/i;
// Reddit's "packaged" MP4 (picture and sound in one file), played by its mobile site for some posts.
const REDDIT_PACKAGED = /^https:\/\/packaged-media\.redd\.it\/([a-z0-9]{5,20})\/[^?#]*\.mp4(?:[?#]|$)/i;
export function redditMedia(url: string): { url: string; key: string } | null {
  const pk = url.match(REDDIT_PACKAGED);
  if (pk) return { url, key: `reddit:${pk[1].toLowerCase()}` };
  const m = url.match(REDDIT_FILE);
  if (!m) return null;
  const file = m[3];
  // the main playlist as found; else the one next to a quality's playlist (same folder, same signature)
  const master = /^hlsplaylist\.m3u8$/i.test(file) ? url : /^hls_\d{3,4}\.m3u8$/i.test(file) ? `${m[1]}HLSPlaylist.m3u8${m[4] || ""}` : null;
  return master ? { url: master, key: `reddit:${m[2].toLowerCase()}` } : null;
}

/** A Reddit post on screen: the title for its video's row, or the row itself when the page names the playlist. */
export function redditItem(id: string, title: string, src: string, page: string): DetectedMedia | null {
  if (!/^[a-z0-9]{5,20}$/i.test(id)) return null;
  const media = src ? redditMedia(src) : null;
  return { url: media?.url ?? "", kind: "hls", page, title: title.slice(0, 120), how: "feed", key: `reddit:${id.toLowerCase()}` };
}

/** Kick's own player gets its stream from Kick's API: a live channel, a recording or a clip, with its name. */
export function kickTitle(name: string, title: string, live: boolean, liveWord: string): string {
  const who = name.trim();
  const what = title.replace(/\s+/g, " ").trim();
  return (who && what ? `${who} — ${what}` : who ? (live ? `${who} · ${liveWord}` : `${who} · Kick`) : what || "Kick").slice(0, 120);
}

// Links that only open an app or its store page: refused quietly, the page stays where it was.
const APP_LINK = /^https?:\/\/(?:play\.google\.com|apps\.apple\.com|itunes\.apple\.com|[\w-]+\.onelink\.me|[\w-]+\.app\.link|app\.adjust\.com|[\w-]+\.adj\.st|[\w-]+\.sng\.link)(?:[/?#]|$)/i;
export const isAppLink = (url: string) => APP_LINK.test(url) || !/^https?:/i.test(url);

export function hostOf(url: string): string {
  const m = url.match(/^https?:\/\/([^/?#:]+)/i);
  return m ? m[1].toLowerCase() : "";
}

// Short-link domains of supported sites.
const ALIASES: Record<string, string> = { "youtu.be": "youtube.com", "fb.watch": "facebook.com", "twitter.com": "x.com",
  "mobile.twitter.com": "x.com", "vm.tiktok.com": "tiktok.com", "vt.tiktok.com": "tiktok.com" };

// Pages the supported sites send you through (cookie consent, TikTok's sign-in and security check, Apple / X sign-in
// for an account on a supported site). Allowed for navigation only; never a video source.
const HELPER_HOSTS = ["consent.google.com", "consent.youtube.com", "appleid.apple.com", "api.twitter.com"];
const HELPER_DOMAINS = ["tiktokv.com", "tiktokv.us", "tiktokv.eu", "tiktokw.us", "tiktokw.eu", "tiktokcdn.com", "tiktokcdn-us.com",
  "tiktokcdn-eu.com", "ttwstatic.com", "byteoversea.com", "ibytedtos.com", "bytedance.com"];
export const isHelperHost = (host: string) => HELPER_HOSTS.includes(host) || HELPER_DOMAINS.some((d) => host === d || host.endsWith(`.${d}`));

/**
 * TikTok (1.8.6): its website is not opened in this browser. In a phone's WebView it keeps asking for its app, stalls
 * its videos and does not tell which video is on screen; videos come to the room the way the web takes them: shared
 * from TikTok's own app (Share → Nexora Watch, App.tsx) or their link pasted.
 */
export function isTikTokHost(host: string): boolean {
  const h = ALIASES[host] ?? host;
  return h === "tiktok.com" || h.endsWith(".tiktok.com");
}

/** TikTok's site in the phone's browser, Chrome: its "Copy link" works there (here it does not). Chrome's own address;
 *  a plain https link would open TikTok's app when it is installed. */
export const TIKTOK_IN_CHROME = `googlechrome://navigate?url=${encodeURIComponent("https://www.tiktok.com/")}`;

/** A TikTok address typed or pasted here: the video it names (its page or a share link), or null. */
export function tiktokLinkOffer(url: string): DetectedMedia | null {
  const offer = copiedOffer(url, "", url, "TikTok");
  return offer && offer.kind === "tiktok" ? offer : null;
}

export function isAllowedHost(host: string, sites: SiteInfo[]): boolean {
  const h = ALIASES[host] ?? host;
  return !!h && sites.some((s) => h === s.domain || h.endsWith(`.${s.domain}`));
}

function classify(url: string, blocked: boolean): DetectedMedia["kind"] {
  if (blocked) return "blocked";
  if (/\.m3u8(\?|#|$)/i.test(url)) return "hls";
  if (/\.(mp4|m4v|mov)(\?|#|$)/i.test(url)) return "mp4";
  if (/\.webm(\?|#|$)/i.test(url)) return "webm";
  return "video";
}

/** Order of the found list: the video on screen first, then official-player pages, then files (main playlists first). */
export function rank(m: DetectedMedia, current?: string | null): number {
  if (current && (m.key ?? m.url) === current) return -2;
  if (PAGE_KINDS.has(m.kind)) return -1;
  if (m.kind === "blocked") return 9;
  if (m.kind === "hls") return HLS_VARIANT.test(m.url) ? 1 : HLS_MASTER.test(m.url) || m.how === "kick" ? 0 : 1;
  if (m.how === "video" || m.how === "source") return 2;
  return 3;
}

/** Adds a found video, or improves the one already listed (a feed item gets its caption, a repeat stays one row). */
export function mergeFound(prev: DetectedMedia[], item: DetectedMedia, max = MAX_ITEMS): DetectedMedia[] {
  const k = item.key ?? item.url;
  const i = prev.findIndex((p) => (p.key ?? p.url) === k || (!!item.url && p.url === item.url) || (item.kind === "blocked" && p.kind === "blocked"));
  if (i >= 0) {
    const old = prev[i];
    const weakOld = !old.title || !!old.weak || /^(@[\w.-]+|TikTok|X)$/.test(old.title);
    const better = !!item.title && weakOld && (!item.weak || !old.title);
    const title = better ? item.title : old.title;
    const url = old.url || item.url;
    if (title === old.title && url === old.url) return prev;
    const next = [...prev];
    next[i] = { ...old, title, url, weak: better ? item.weak : old.weak };
    return next;
  }
  return [...prev, { ...item, at: item.at ?? Date.now() }].slice(-max);
}

// While the browser is closed its page stays open (paused and muted), so it opens again where the person left it;
// after this long it is let go (the address and the found list stay, the page loads again).
export const KEEP_ALIVE_MS = 10 * 60 * 1000;
// Pauses and mutes the page's media while the browser is hidden, and stops anything from starting meanwhile.
export const HIDE_JS = String.raw`(function(){window.__nxHidden=true;
if(!window.__nxHideHook){window.__nxHideHook=true;document.addEventListener('play',function(e){if(window.__nxHidden&&e.target&&e.target.pause){try{e.target.pause()}catch(x){}}},true);}
var l=document.querySelectorAll('video,audio');for(var i=0;i<l.length;i++){var m=l[i];if(m.__nxMuted===undefined)m.__nxMuted=m.muted;m.muted=true;try{m.pause()}catch(x){}}})();true;`;
// Shown again: sound as it was, nothing starts by itself.
export const SHOW_JS = String.raw`(function(){window.__nxHidden=false;
var l=document.querySelectorAll('video,audio');for(var i=0;i<l.length;i++){var m=l[i];if(m.__nxMuted!==undefined){m.muted=m.__nxMuted;m.__nxMuted=undefined;}}})();true;`;

/** What a found video's row shows after it was picked. */
type RowState = { state: "busy" | "added" | "queued" | "sent" | "error"; id?: string; canPlayNow?: boolean; error?: string | null };
type Tone = "info" | "ok" | "error";
const TONE: Record<Tone, { icon: IconName; color: string }> = {
  info: { icon: "shield-checkmark", color: C.warning },
  ok: { icon: "checkmark-circle", color: C.success },
  error: { icon: "alert-circle", color: C.error },
};

export function BrowserModal({
  visible,
  onClose,
  onPick,
  onPlayNow,
  userAgent,
  backRef,
}: {
  visible: boolean;
  onClose: () => void;
  /** Sends the video to the room; resolves with what the room did. The browser stays open meanwhile. */
  onPick: (m: DetectedMedia) => Promise<PickOutcome>;
  /** A queued pick, wanted at once (the room's host). */
  onPlayNow: (id: string) => Promise<PickOutcome>;
  /** Chrome's agent instead of the WebView's (App.tsx: cleanUserAgent), so sites show their normal pages. */
  userAgent?: string | null;
  /** Android's back button (App.tsx): back in the site first, the browser closes from its first page. */
  backRef?: { current: (() => void) | null };
}) {
  const t = useT();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const web = useRef<WebView>(null);
  const [sites, setSites] = useState<SiteInfo[]>(FALLBACK_CONFIG.allowed_sites.filter((x) => x.domain !== "drive.google.com"));
  const [url, setUrl] = useState<string | null>(null); // null = start page with supported sites
  const [address, setAddress] = useState("");
  const [nav, setNav] = useState({ back: false, fwd: false, loading: false });
  const [found, setFound] = useState<DetectedMedia[]>([]);
  const [listOpen, setListOpen] = useState(false);
  const [rows, setRows] = useState<Record<string, RowState>>({}); // by the row's address
  const [notice, setNotice] = useState<{ text: string; tone: Tone } | null>(null);
  const say = (text: string, tone: Tone = "info") => setNotice({ text, tone });
  const [alive, setAlive] = useState(true); // the page is kept while the browser is closed (KEEP_ALIVE_MS)
  const [current, setCurrent] = useState<string | null>(null); // key of the video on screen
  const [webKey, setWebKey] = useState(0); // a new WebView after Android killed the page (see recover)
  const [tikTok, setTikTok] = useState(false); // the start page shows how TikTok videos are added (isTikTokHost)
  // TikTok in Chrome; without Chrome, the phone's own choice for TikTok's address (its browser or TikTok's app).
  const openTikTok = () =>
    Linking.openURL(TIKTOK_IN_CHROME).catch(() => Linking.openURL("https://www.tiktok.com/").catch(() => say(t("b_tk_noapp"), "error")));
  const pageHost = useRef("");
  const lastPage = useRef<string | null>(null);
  const loaded = useRef(false); // a page of the opened site has loaded (a refused link then leaves it on screen)
  const leftAt = useRef(0);
  // The page tried to go to a site outside the list: refused, with the site's name. Nothing loaded yet (the site
  // redirected straight away): back to the site list, not a black page; once a page of the site is on screen it stays.
  const leave = (host: string) => {
    say(host === "accounts.google.com" ? t("b_no_login") : t("b_blocked_nav", { host }));
    if (!loaded.current) {
      setUrl(null);
      setAddress("");
    }
  };

  useEffect(() => {
    // Drive needs a Google sign-in, which Google blocks inside in-app browsers: Drive links are added by pasting
    // the share link in the Video tab instead, so it is not offered here.
    if (visible) loadConfig().then((c) => setSites(c.allowed_sites.filter((x) => x.domain !== "drive.google.com")));
  }, [visible]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 3500);
    return () => clearTimeout(timer);
  }, [notice]);

  // Slides in and out like the old full-screen modal, but stays mounted: the site's page is still there next time.
  const slide = useRef(new Animated.Value(visible ? 0 : height + 40)).current;
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    Animated.timing(slide, { toValue: visible ? 0 : height + 40, duration: 260, useNativeDriver: true }).start();
  }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!visible) slide.setValue(height + 40); // turned while closed
  }, [height]); // eslint-disable-line react-hooks/exhaustive-deps

  // Closed: the page is paused and muted, and let go after KEEP_ALIVE_MS. Opened: sound back, or the page again.
  useEffect(() => {
    if (visible) {
      if (!alive) {
        if (lastPage.current) setUrl(lastPage.current);
        setAlive(true);
      } else web.current?.injectJavaScript(SHOW_JS);
      return;
    }
    Keyboard.dismiss();
    web.current?.injectJavaScript(HIDE_JS);
    const timer = setTimeout(() => {
      setAlive(false);
      setNav({ back: false, fwd: false, loading: false });
    }, KEEP_ALIVE_MS);
    return () => clearTimeout(timer);
  }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps

  // A row is listed once it has something to play (a Reddit post's title can arrive before its playlist).
  const sorted = useMemo(
    () => found.filter((m) => !!m.url).sort((a, b) => rank(a, current) - rank(b, current) || (b.at ?? 0) - (a.at ?? 0)),
    [found, current],
  );
  const shareable = sorted.filter((m) => m.kind !== "blocked");

  const addItem = (item: DetectedMedia) => setFound((prev) => mergeFound(prev, item));
  // The page now on screen, when it is a video of an official-player site: listed first.
  const offerPage = (pageUrl: string, title: string) => {
    const offer = pageOffer(pageUrl, title, t("yt_video"));
    if (!offer) return;
    addItem(offer);
    setCurrent(offer.key ?? offer.url);
  };
  // Android kills a page's renderer when memory runs out (heavy feeds); that WebView cannot be used again. A new one
  // opens the page that was on screen, and what was found so far stays in the list.
  const recover = () => {
    say(t("b_reloaded"));
    if (lastPage.current) setUrl(lastPage.current);
    setWebKey((k) => k + 1);
  };
  // Android's back button: back in the site first, the browser closes from its first page.
  const back = () => {
    if (url && alive && nav.back) web.current?.goBack();
    else onClose();
  };
  if (backRef) backRef.current = back;

  const open = (target: string) => {
    const host = hostOf(target);
    if (!isAllowedHost(host, sites)) {
      say(t("b_unsupported"));
      return;
    }
    if (isTikTokHost(host)) {
      // TikTok's site is not opened here: a TikTok video link typed or pasted goes to the room, else how to share it.
      const offer = tiktokLinkOffer(target);
      if (offer) void pick(offer);
      else setTikTok(true);
      return;
    }
    setTikTok(false);
    setFound([]);
    setCurrent(null);
    setListOpen(false);
    pageHost.current = host;
    lastPage.current = target;
    loaded.current = false;
    setUrl(target);
    setAddress(target);
  };

  const submitAddress = () => {
    const t = address.trim();
    if (!t) return;
    if (/^https?:\/\//i.test(t)) return open(t);
    if (/^[\w-]+(\.[\w-]+)+(\/.*)?$/.test(t)) return open(`https://${t}`);
    // Free text: search on YouTube (a supported site) instead of a general web search.
    open(`https://m.youtube.com/results?search_query=${encodeURIComponent(t)}`);
  };

  const setRow = (key: string, row: RowState) => setRows((r) => ({ ...r, [key]: row }));
  const tell = (o: PickOutcome) => {
    if (o.state === "added") say(t("b_added"), "ok");
    else if (o.state === "queued") say(t("b_queued"), "ok");
    else if (o.state === "sent") say(t("b_sent"), "ok");
    else say(o.error ?? t("b_no_answer"), "error");
  };
  // The browser stays open: the next video can be picked while this one is still on its way to the room.
  const pick = async (m: DetectedMedia) => {
    const key = m.url;
    if (rows[key]?.state === "busy") return;
    setRow(key, { state: "busy" });
    let o: PickOutcome;
    try {
      o = await onPick(m);
    } catch {
      o = { id: "", state: "error", canPlayNow: false, title: null, error: null };
    }
    setRow(key, { state: o.state, id: o.id, canPlayNow: o.canPlayNow, error: o.error });
    tell(o);
  };
  const playNow = async (key: string, id: string) => {
    setRow(key, { state: "busy", id });
    let o: PickOutcome;
    try {
      o = await onPlayNow(id);
    } catch {
      o = { id, state: "error", canPlayNow: false, title: null, error: null };
    }
    // When it could not be played now it is still in the queue.
    setRow(key, o.state === "error" ? { state: "queued", id, canPlayNow: true, error: o.error ?? t("b_no_answer") } : { state: o.state, id, canPlayNow: o.canPlayNow });
    tell(o);
  };
  const rowText = (r: RowState) =>
    r.error ? r.error : r.state === "added" ? t("b_added") : r.state === "queued" ? t("b_queued") : r.state === "sent" ? t("b_sent") : t("b_no_answer");

  const remove = (u: string) => setFound((prev) => prev.filter((x) => x.url !== u));

  // The start page: typing filters the sites and offers the search (or the address) right away.
  const typed = !url ? address.trim() : "";
  const looksAddress = /^https?:\/\//i.test(typed) || /^[\w-]+(\.[\w-]+)+(\/.*)?$/.test(typed);
  const shownSites = typed && !looksAddress
    ? sites.filter((x) => x.name.toLowerCase().includes(typed.toLowerCase()) || x.domain.includes(typed.toLowerCase()))
    : sites;

  return (
    <Animated.View
      pointerEvents={visible ? "auto" : "none"}
      importantForAccessibility={visible ? "auto" : "no-hide-descendants"}
      accessibilityElementsHidden={!visible}
      style={[StyleSheet.absoluteFill, { transform: [{ translateY: slide }] }]}
    >
      <KeyboardAvoidingView style={{ flex: 1, backgroundColor: C.bg }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <View style={[styles.bar, { paddingTop: insets.top + 8 }]}>
          <IconButton icon="close" onPress={onClose} label={t("close")} />
          <View style={styles.address}>
            <Ionicons name={url ? "lock-closed" : "search"} size={14} color={C.muted} />
            <TextInput
              value={address}
              onChangeText={setAddress}
              onFocus={() => setListOpen(false)}
              onSubmitEditing={submitAddress}
              placeholder={t("b_ph")}
              placeholderTextColor={C.dim}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              returnKeyType="go"
              selectTextOnFocus
              style={styles.addrInput}
            />
            {nav.loading && <ActivityIndicator size="small" color={C.cyan} />}
            {!!url && (
              <Pressable
                hitSlop={8}
                onPress={() => {
                  setUrl(null);
                  setFound([]);
                  setAddress("");
                }}
              >
                <Ionicons name="apps" size={18} color={C.muted} />
              </Pressable>
            )}
          </View>
        </View>

        {notice && (
          <View style={[styles.notice, { backgroundColor: TONE[notice.tone].color + "18", borderBottomColor: TONE[notice.tone].color + "44" }]}>
            <Ionicons name={TONE[notice.tone].icon} size={16} color={TONE[notice.tone].color} />
            <Text style={styles.noticeText}>{notice.text}</Text>
          </View>
        )}

        <View style={{ flex: 1 }}>
          {!url ? (
            <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }}>
              {!!typed && (
                <Pressable onPress={submitAddress} style={({ pressed }) => [styles.searchRow, pressed && { opacity: 0.8 }]} accessibilityRole="button">
                  <Ionicons name={looksAddress ? "globe-outline" : "logo-youtube"} size={18} color={looksAddress ? C.cyan : "#ff4e45"} />
                  <Text style={styles.searchText} numberOfLines={1}>
                    {t(looksAddress ? "b_open_addr" : "b_search_yt", { q: typed })}
                  </Text>
                  <Ionicons name="arrow-forward" size={16} color={C.muted} />
                </Pressable>
              )}
              {tikTok && (
                <View style={styles.tk} accessibilityLabel={t("b_tk_title")}>
                  <Text style={styles.tkTitle}>{t("b_tk_title")}</Text>
                  <Text style={styles.tkText}>{t("b_tk_why")}</Text>
                  {(["b_tk_1", "b_tk_2", "b_tk_3"] as const).map((k, i) => (
                    <View key={k} style={styles.tkStep}>
                      <Text style={styles.tkNum}>{i + 1}</Text>
                      <Text style={styles.tkText}>{t(k)}</Text>
                    </View>
                  ))}
                  <Pressable onPress={openTikTok} style={({ pressed }) => [styles.tkGo, pressed && { opacity: 0.85 }]} accessibilityRole="button">
                    <Ionicons name="open-outline" size={17} color="#fff" />
                    <Text style={styles.tkGoText}>{t("b_tk_open")}</Text>
                  </Pressable>
                  <Text style={styles.tkTip}>{t("b_tk_app")}</Text>
                  <Pressable onPress={() => setTikTok(false)} style={styles.tkBack} accessibilityRole="button">
                    <Text style={styles.tkBackText}>{t("b_tk_back")}</Text>
                  </Pressable>
                </View>
              )}
              <Text style={styles.startTitle}>{t("b_title")}</Text>
              <Text style={styles.startSub}>{t("b_sub")}</Text>
              <View style={styles.grid}>
                {shownSites.map((s) => (
                  <Pressable key={s.domain} onPress={() => open(`https://${s.domain === "youtube.com" ? "m.youtube.com" : s.domain}`)} style={({ pressed }) => [styles.site, pressed && { opacity: 0.8 }]}>
                    <View style={styles.siteIcon}>
                      <Text style={styles.siteLetter}>{s.name.slice(0, 1)}</Text>
                    </View>
                    <Text style={styles.siteName} numberOfLines={1}>
                      {s.name}
                    </Text>
                    <Text style={styles.siteDomain} numberOfLines={1}>
                      {s.domain}
                    </Text>
                    {s.beta && (
                      <View style={styles.siteBeta}>
                        <Badge text={t("sp_beta")} color={C.warning} />
                      </View>
                    )}
                  </Pressable>
                ))}
              </View>
              <View style={styles.legal}>
                <Ionicons name="information-circle" size={16} color={C.muted} />
                <Text style={styles.legalText}>{t("b_legal")}</Text>
              </View>
              {/* which app is installed: the APK's name carries the same number */}
              {!!APP_VERSION && <Text style={styles.version}>{t("version", { v: APP_VERSION })}</Text>}
            </ScrollView>
          ) : !alive ? (
            <View style={{ flex: 1, backgroundColor: "#000" }} />
          ) : (
            <WebView
              key={webKey}
              ref={web}
              source={{ uri: url }}
              userAgent={userAgent ?? undefined}
              injectedJavaScriptBeforeContentLoaded={DETECTOR}
              injectedJavaScript={DETECTOR}
              injectedJavaScriptForMainFrameOnly={false}
              injectedJavaScriptBeforeContentLoadedForMainFrameOnly={false}
              onShouldStartLoadWithRequest={(r) => {
                if (r.url === "about:blank") return true;
                // iOS tells a frame's navigation apart (isTopFrame false: let through). Android asks only about the
                // page itself for web addresses (a frame's http(s) loads never come here), and about any frame for
                // other schemes (an app's link in a hidden frame).
                const top = (r as any).isTopFrame !== false;
                if (top && /^https?:/i.test(r.url) && isTikTokHost(hostOf(r.url))) {
                  // A link to TikTok on another site's page: its video is offered here, TikTok's site is not opened.
                  const offer = tiktokLinkOffer(r.url);
                  if (offer) {
                    addItem(offer);
                    setCurrent(offer.key ?? offer.url);
                  }
                  say(t(offer ? "b_tk_found" : "b_tk_here"));
                  return false;
                }
                if (isAppLink(r.url)) {
                  // "Open the app" buttons (intent://, the store, app links): refused, the page stays as it was.
                  if (top && /^https?:/i.test(r.url)) say(t("b_app_link"));
                  return !top && /^https?:/i.test(r.url);
                }
                if (!top) return true;
                const host = hostOf(r.url);
                if (isAllowedHost(host, sites) || isHelperHost(host)) return true;
                leave(host);
                return false;
              }}
              onLoadStart={(e) => {
                // A form sent with POST (a sign-in) is not asked about above on Android: the page is stopped here.
                const u = e.nativeEvent.url || "";
                if (!/^https?:/i.test(u)) return;
                const host = hostOf(u);
                if (isAllowedHost(host, sites) || isHelperHost(host)) return;
                web.current?.stopLoading();
                leave(host);
              }}
              onNavigationStateChange={(s) => {
                setNav({ back: s.canGoBack, fwd: s.canGoForward, loading: s.loading });
                if (s.loading) return;
                // A sign-in / consent page on the way, or a page being sent back: the site's address and list stay.
                if (/^https?:/i.test(s.url) && !isAllowedHost(hostOf(s.url), sites)) return;
                if (/^https?:/i.test(s.url)) loaded.current = true;
                setAddress(s.url);
                if (/^https?:/i.test(s.url)) lastPage.current = s.url;
                const host = hostOf(s.url);
                if (host && host !== pageHost.current) {
                  // New site: forget videos detected on the previous one.
                  pageHost.current = host;
                  setFound([]);
                  setCurrent(null);
                }
                offerPage(s.url, s.title || "");
              }}
              onRenderProcessGone={recover}
              onContentProcessDidTerminate={recover}
              onMessage={(e) => {
                let m: any;
                try {
                  m = JSON.parse(e.nativeEvent.data);
                } catch {
                  return;
                }
                if (m?.t === "nav" && typeof m.url === "string") {
                  // The page changed without loading (TikTok, YouTube are single-page apps).
                  const h = hostOf(m.url);
                  if (!isAllowedHost(h, sites)) {
                    // A page outside the supported sites came up after all (a POST, see onLoadStart): back.
                    if (h && !isHelperHost(h) && Date.now() - leftAt.current > 1500) {
                      leftAt.current = Date.now();
                      if (loaded.current) web.current?.goBack();
                      else {
                        setUrl(null);
                        setAddress("");
                      }
                    }
                    return;
                  }
                  lastPage.current = m.url;
                  setAddress(m.url);
                  offerPage(m.url, String(m.title || ""));
                  return;
                }
                if (m?.t === "copied" && typeof m.url === "string") {
                  // A link copied or shared on the page (TikTok's Share -> Copy link): the video on screen.
                  const page = String(m.page || "");
                  if (!isAllowedHost(hostOf(page), sites)) return;
                  const it = copiedOffer(m.url, String(m.title || ""), page, t("yt_video"));
                  if (!it || !isAllowedHost(hostOf(it.url), sites)) {
                    say(t("b_copy_none"));
                    return;
                  }
                  addItem(it);
                  setCurrent(it.key ?? it.url);
                  setListOpen(true);
                  say(t("b_copy_found"), "ok");
                  return;
                }
                if (m?.t === "item" && m.site === "reddit" && typeof m.id === "string") {
                  // A Reddit post on screen: its title (and playlist, when the page names it) for the video's row.
                  const page = String(m.page || "");
                  if (!isAllowedHost(hostOf(page), sites)) return;
                  const it = redditItem(m.id, String(m.title || ""), typeof m.src === "string" ? m.src : "", page);
                  if (it) addItem(it);
                  return;
                }
                if (m?.t === "item" && (m.site === "tiktok" || m.site === "x") && typeof m.id === "string") {
                  // A video of a feed: TikTok's (its official player) or an X post (its video file), in sync.
                  const page = String(m.page || "");
                  if (!isAllowedHost(hostOf(page), sites)) return;
                  const make = m.site === "x" ? xItem : tiktokItem;
                  const it = make(m.id, typeof m.author === "string" ? m.author : "", String(m.title || ""), page, !!m.current);
                  if (!it) return;
                  addItem(it);
                  if (m.current) setCurrent(it.key ?? it.url);
                  return;
                }
                if (m?.t !== "media" || typeof m.url !== "string") return;
                const page = String(m.page || "");
                if (!isAllowedHost(hostOf(page), sites)) return;
                // Official-player sites: the page itself is offered instead (pageOffer, above).
                if (isOfficialHost(hostOf(page)) || isPartialStream(m.url)) return;
                const how = String(m.how || "");
                const ph = hostOf(page);
                if (how === "kick") {
                  // A Kick channel, recording or clip, as Kick's API names it (never the site's 10-second previews).
                  addItem({ url: m.url, kind: classify(m.url, false), page, how, live: !!m.live,
                    title: kickTitle(String(m.name || ""), String(m.title || ""), !!m.live, t("b_live_word")),
                    key: `kick:${m.url.split("?")[0]}` });
                  return;
                }
                if (ph === "kick.com" || ph.endsWith(".kick.com")) return;
                const rd = /(^|\.)redd\.it$/.test(hostOf(m.url)) ? redditMedia(m.url) : null;
                if (/(^|\.)redd\.it$/.test(hostOf(m.url))) {
                  if (!rd) return; // a quality's file, picture or sound only: the main playlist is the row
                  addItem({ url: rd.url, kind: classify(rd.url, false), page, how, key: rd.key, weak: true, title: String(m.title || "").slice(0, 120) });
                  return;
                }
                addItem({
                  url: m.url,
                  kind: classify(m.url, !!m.blocked),
                  page,
                  title: String(m.title || "").slice(0, 120),
                  how,
                  duration: typeof m.duration === "number" ? m.duration : undefined,
                });
              }}
              allowsInlineMediaPlayback
              mediaPlaybackRequiresUserAction={false}
              allowsFullscreenVideo
              javaScriptEnabled
              domStorageEnabled
              setSupportMultipleWindows={false}
              style={{ backgroundColor: "#000" }}
            />
          )}
        </View>

        {listOpen && (
          <View style={[styles.sheet, { maxHeight: height * 0.42 }]}>
            <View style={styles.sheetHead}>
              <Text style={styles.sheetTitle}>{t("b_found")}</Text>
              {found.length > 0 && (
                <Pressable onPress={() => setFound([])} hitSlop={8} style={styles.clearBtn}>
                  <Ionicons name="trash-outline" size={14} color={C.error} />
                  <Text style={{ color: C.error, fontWeight: "800", fontSize: 12 }}>{t("b_clear")}</Text>
                </Pressable>
              )}
            </View>
            {sorted.length === 0 ? (
              <Text style={styles.hint}>{t("b_hint")}</Text>
            ) : (
              <FlatList
                data={sorted}
                extraData={rows}
                keyExtractor={(m) => m.url}
                contentContainerStyle={{ gap: 8, paddingBottom: 4 }}
                keyboardShouldPersistTaps="handled"
                renderItem={({ item }) => {
                  const row = rows[item.url];
                  const done = row && row.state !== "busy" && row.state !== "error";
                  return (
                  <View style={styles.item}>
                    <View style={{ flex: 1, gap: 3 }}>
                      <View style={{ flexDirection: "row", gap: 6, alignItems: "center" }}>
                        <Badge
                          text={item.kind === "blocked" ? t("b_protected") : item.live ? t("b_live") : item.kind.toUpperCase()}
                          color={item.kind === "blocked" || item.live ? C.error : item.kind === "hls" || PAGE_KINDS.has(item.kind) ? C.cyan : C.purple}
                        />
                        {!!item.duration && item.duration > 0 && (
                          <Text style={styles.meta}>
                            {Math.floor(item.duration / 60)}:{String(Math.floor(item.duration % 60)).padStart(2, "0")}
                          </Text>
                        )}
                      </View>
                      <Text style={styles.itemTitle} numberOfLines={1}>
                        {item.title || hostOf(item.page)}
                      </Text>
                      <Text style={styles.meta} numberOfLines={1}>
                        {item.kind === "blocked" ? t("b_protected_d") : hostOf(item.page) || hostOf(item.url)}
                      </Text>
                      {row && row.state !== "busy" && (
                        <View style={styles.status}>
                          <Text style={[styles.statusText, { color: row.error || row.state === "error" ? C.error : C.success }]} numberOfLines={2}>
                            {rowText(row)}
                          </Text>
                          {row.canPlayNow && !!row.id && (
                            <Pressable onPress={() => playNow(item.url, row.id!)} hitSlop={8} accessibilityRole="button">
                              <Text style={styles.playNow}>{t("b_play_now")}</Text>
                            </Pressable>
                          )}
                        </View>
                      )}
                    </View>
                    {item.kind !== "blocked" && (
                      <Pressable
                        onPress={() => pick(item)}
                        disabled={row?.state === "busy" || !!done}
                        style={[styles.play, done && styles.playDone]}
                        accessibilityRole="button"
                      >
                        {row?.state === "busy" ? (
                          <ActivityIndicator color="#fff" />
                        ) : done ? (
                          <Ionicons name="checkmark" size={18} color={C.success} />
                        ) : (
                          <Ionicons name="play" size={18} color="#fff" />
                        )}
                      </Pressable>
                    )}
                    <Pressable onPress={() => remove(item.url)} hitSlop={8} style={styles.del} accessibilityLabel={t("close")}>
                      <Ionicons name="close" size={18} color={C.muted} />
                    </Pressable>
                  </View>
                  );
                }}
              />
            )}
          </View>
        )}

        <View style={[styles.bottom, { paddingBottom: insets.bottom + 8 }]}>
          <IconButton icon="chevron-back" onPress={() => (nav.back ? web.current?.goBack() : setUrl(null))} color={url ? C.text : C.dim} />
          <IconButton icon="refresh" onPress={() => web.current?.reload()} color={url ? C.text : C.dim} />
          <Pressable onPress={() => setListOpen((o) => !o)} style={[styles.detectBtn, shareable.length > 0 && styles.detectOn]}>
            <Ionicons name="videocam" size={18} color={shareable.length ? "#fff" : C.muted} />
            <Text style={[styles.detectText, { color: shareable.length ? "#fff" : C.muted }]}>
              {shareable.length ? t("b_n_found", { n: shareable.length }) : url ? t("b_searching") : t("b_pick_site")}
            </Text>
            <Ionicons name={listOpen ? "chevron-down" : "chevron-up"} size={16} color={shareable.length ? "#fff" : C.muted} />
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  searchRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, paddingVertical: 13, borderRadius: R.lg, backgroundColor: C.card, borderWidth: 1, borderColor: C.border },
  searchText: { flex: 1, color: C.text, fontSize: 14, fontWeight: "700" },
  bar: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 10, paddingBottom: 8, backgroundColor: C.card, borderBottomWidth: 1, borderBottomColor: C.border },
  address: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: C.input, borderRadius: R.pill, paddingHorizontal: 14, height: 42 },
  addrInput: { flex: 1, color: C.text, fontSize: 14, paddingVertical: 0 },
  notice: { flexDirection: "row", gap: 8, alignItems: "center", padding: 10, backgroundColor: C.warning + "18", borderBottomWidth: 1, borderBottomColor: C.warning + "44" },
  noticeText: { flex: 1, color: C.text, fontSize: 12 },
  startTitle: { color: C.text, fontSize: 22, fontWeight: "900" },
  startSub: { color: C.muted, fontSize: 13, lineHeight: 19 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  site: { width: "48%", flexGrow: 1, backgroundColor: C.card, borderRadius: R.md, borderWidth: 1, borderColor: C.border, padding: 14, gap: 4 },
  siteIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: C.purpleDeep, borderWidth: 1, borderColor: C.purple + "77", alignItems: "center", justifyContent: "center", marginBottom: 6 },
  siteLetter: { color: C.text, fontSize: 18, fontWeight: "900" },
  siteName: { color: C.text, fontSize: 15, fontWeight: "800" },
  siteDomain: { color: C.muted, fontSize: 11 },
  siteBeta: { position: "absolute", top: 8, right: 8 },
  legal: { flexDirection: "row", gap: 8, padding: 12, backgroundColor: C.card, borderRadius: R.md, borderWidth: 1, borderColor: C.border },
  legalText: { flex: 1, color: C.muted, fontSize: 12, lineHeight: 17 },
  tk: { gap: 10, padding: 16, backgroundColor: C.card, borderRadius: R.lg, borderWidth: 1, borderColor: C.cyan + "55" },
  tkTitle: { color: C.text, fontSize: 18, fontWeight: "900" },
  tkStep: { flexDirection: "row", gap: 10, alignItems: "flex-start" },
  tkNum: { width: 22, height: 22, borderRadius: 11, overflow: "hidden", textAlign: "center", lineHeight: 22, fontSize: 12, fontWeight: "900", color: "#000", backgroundColor: C.cyan },
  tkText: { flex: 1, color: C.text, fontSize: 14, lineHeight: 20 },
  tkGo: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, marginTop: 4, paddingVertical: 13, borderRadius: R.md, backgroundColor: "#fe2c55" },
  tkGoText: { color: "#fff", fontSize: 15, fontWeight: "800" },
  tkTip: { color: C.muted, fontSize: 12, lineHeight: 17 },
  tkBack: { alignSelf: "center", paddingVertical: 6, paddingHorizontal: 12 },
  version: { color: C.dim, fontSize: 11, textAlign: "center" },
  tkBackText: { color: C.muted, fontSize: 13, fontWeight: "700" },
  bottom: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 10, paddingTop: 8, backgroundColor: C.card, borderTopWidth: 1, borderTopColor: C.border },
  detectBtn: { flex: 1, height: 42, borderRadius: R.pill, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: C.input },
  detectOn: { backgroundColor: C.purple },
  detectText: { fontSize: 14, fontWeight: "800" },
  sheet: { backgroundColor: C.card, borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 14, gap: 10, borderTopWidth: 1, borderColor: C.border },
  sheetHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  sheetTitle: { color: C.text, fontSize: 16, fontWeight: "800" },
  clearBtn: { flexDirection: "row", alignItems: "center", gap: 4 },
  hint: { color: C.muted, fontSize: 13 },
  item: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: C.cardHi, borderRadius: 14, padding: 12 },
  itemTitle: { color: C.text, fontSize: 14, fontWeight: "700" },
  meta: { color: C.muted, fontSize: 11 },
  play: { width: 40, height: 40, borderRadius: 20, backgroundColor: C.purple, alignItems: "center", justifyContent: "center" },
  playDone: { backgroundColor: C.cardHi, borderWidth: 1, borderColor: C.success + "66" },
  status: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", columnGap: 10, rowGap: 2, marginTop: 1 },
  statusText: { fontSize: 11, fontWeight: "700", flexShrink: 1 },
  playNow: { color: C.cyan, fontSize: 12, fontWeight: "800" },
  del: { width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center", backgroundColor: C.input },
});
