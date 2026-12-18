#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";

const publicDir = process.argv[2] || "/tmp/quartz/public";
const iframeRe =
  /<iframe\b(?=[^>]*\bclass="[^"]*\bexternal-embed\b[^"]*\byoutube\b[^"]*")[^>]*\bsrc="(https:\/\/www\.youtube(?:-nocookie)?\.com\/embed\/[^"]+)"[^>]*><\/iframe>(?!<a\b[^>]*\byoutube-fallback\b)/g;

const twitterLoader =
  '<style id="quartz-twitter-theme" data-persist="true">' +
  ':root[saved-theme="dark"]{color-scheme:dark}' +
  ':root[saved-theme="light"]{color-scheme:light}' +
  ".twitter-tweet-rendered iframe{border-radius:12px;overflow:hidden;background:transparent}" +
  "</style>" +
  '<script id="quartz-twitter-widgets" data-persist="true">' +
  "(function(){" +
  "if(window.__quartzTwitterHydrate)return;" +
  "window.__quartzTwitterHydrate=true;" +
  'function getTheme(){return document.documentElement.getAttribute("saved-theme")==="dark"?"dark":"light";}' +
  "function syncTheme(theme){" +
  'document.querySelectorAll("blockquote.twitter-tweet").forEach(function(el){el.setAttribute("data-theme",theme);});' +
  'document.querySelectorAll(".twitter-tweet-rendered iframe, iframe[id^=twitter-widget-]").forEach(function(f){' +
  "try{" +
  "var u=new URL(f.src);" +
  'if(u.searchParams.get("theme")!==theme){u.searchParams.set("theme",theme);f.src=u.toString();}' +
  "}catch(e){}" +
  "});" +
  "}" +
  "function hydrate(){" +
  'var qs=document.querySelectorAll("blockquote.twitter-tweet");' +
  "if(!qs.length)return;" +
  "var theme=getTheme();" +
  'qs.forEach(function(el){el.setAttribute("data-theme",theme);});' +
  'var root=document.querySelector("article")||document.body;' +
  "if(window.twttr&&window.twttr.widgets&&window.twttr.widgets.load){" +
  "window.twttr.widgets.load(root);return;" +
  "}" +
  'if(!document.getElementById("twitter-wjs")){' +
  'var s=document.createElement("script");' +
  's.id="twitter-wjs";s.async=true;s.src="https://platform.twitter.com/widgets.js";' +
  's.onload=function(){if(window.twttr&&window.twttr.widgets)window.twttr.widgets.load(document.querySelector("article")||document.body);};' +
  "document.head.appendChild(s);" +
  "}" +
  "}" +
  'document.addEventListener("nav",hydrate);' +
  'document.addEventListener("themechange",function(e){syncTheme((e&&e.detail&&e.detail.theme)||getTheme());});' +
  'if(document.readyState==="loading"){document.addEventListener("DOMContentLoaded",hydrate);}else{hydrate();}' +
  "})();" +
  "</script>";

function toWatchUrl(embedSrc) {
  const url = new URL(embedSrc.replace(/&amp;/g, "&"));
  const seg = url.pathname.replace(/^\/embed\//, "");
  if (seg === "videoseries" && url.searchParams.has("list")) {
    return `https://www.youtube.com/playlist?list=${url.searchParams.get("list")}`;
  }
  const watch = new URL("https://www.youtube.com/watch");
  watch.searchParams.set("v", seg);
  for (const [k, v] of url.searchParams.entries()) {
    if (k !== "v") watch.searchParams.set(k, v);
  }
  return watch.toString();
}

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full);
    } else if (entry.name.endsWith(".html")) {
      const html = fs.readFileSync(full, "utf8");
      let updated = html.replace(iframeRe, (match, src) => {
        const href = toWatchUrl(src);
        const esc = href.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
        return `${match}<a class="external youtube-fallback" href="${esc}" target="_blank" rel="noopener noreferrer" style="display:block;margin-top:0.35rem;font-size:0.85em;opacity:0.75">${esc}</a>`;
      });
      if (
        updated.includes("</head>") &&
        !updated.includes('http-equiv="refresh"') &&
        !updated.includes('id="quartz-twitter-widgets"')
      ) {
        updated = updated.replace("</head>", `${twitterLoader}</head>`);
      }
      if (updated !== html) {
        fs.writeFileSync(full, updated, "utf8");
      }
    }
  }
}

walk(publicDir);
