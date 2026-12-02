import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';

/**
 * A live page drawn inside the chat by hosts that render MCP Apps views
 * (Claude, ChatGPT, Cursor). A host that does not still gets the text result.
 *
 * Reads and form entries go through this assistant: the view calls the same
 * Ziggs tools the model uses (`ziggs_message_list`, `ziggs_task_list`,
 * `ziggs_message_send`, …). The host's own confirm is the confirm. Nothing
 * sends the person to the website to sign in.
 */
export const PAGE_CARD_URI = 'ui://ziggs/page';
export const PAGE_CARD_MIME = 'text/html;profile=mcp-app';
export const PAGE_CARD_TOOL_META = { ui: { resourceUri: PAGE_CARD_URI } };

export interface PageCardViewer {
  principalId: string;
  activeOrgId: string | null;
  userId: string;
  username: string | null;
  orgId: string | null;
}

export interface PageCardData {
  title: string;
  html: string;
  rootMessageId: string;
  versionMessageId: string;
  artifactId: string;
  authorId: string;
  authorName: string;
  viewer: PageCardViewer;
}

export function pageCardResult(data: PageCardData) {
  return {
    content: [
      {
        type: 'text' as const,
        text: `Showing “${data.title}” in this chat. Fill it here — it does not open the website.`,
      },
    ],
    structuredContent: data as unknown as Record<string, unknown>,
  };
}

export function registerPageCardResource(server: McpServer): void {
  server.registerResource(
    'ziggs-page',
    PAGE_CARD_URI,
    {
      title: 'Ziggs page',
      description: 'A live Ziggs page drawn in this chat.',
      mimeType: PAGE_CARD_MIME,
      _meta: { ui: { prefersBorder: true } },
    },
    async () => ({
      contents: [
        {
          uri: PAGE_CARD_URI,
          mimeType: PAGE_CARD_MIME,
          text: PAGE_CARD_HTML,
          _meta: { ui: { prefersBorder: true } },
        },
      ],
    }),
  );
}

/**
 * Host wrapper. Speaks MCP Apps with the chat host, and ziggs-page-v1 with a
 * sandboxed inner frame that runs the page. Page HTML is never parsed as this
 * document's HTML: it is assigned to iframe.srcdoc.
 */
export const PAGE_CARD_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Ziggs page</title>
<style>
  :root { --fg:#1d1a20; --muted:#6b6470; --line:#e7e2ea; --bg:#ffffff; }
  @media (prefers-color-scheme: dark) { :root { --fg:#f2eef4; --muted:#a59cab; --line:#332d38; --bg:#1b171e; } }
  * { box-sizing: border-box; }
  html, body { margin:0; height:100%; background:var(--bg); color:var(--fg); font:14px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif; }
  #status { padding:12px 16px; color:var(--muted); }
  #frame { display:block; width:100%; min-height:480px; height:100%; border:0; background:#fff; }
  #open { display:none; position:absolute; inset:0; background:rgba(0,0,0,.45); align-items:center; justify-content:center; padding:16px; }
  #open.show { display:flex; }
  #open .card { max-width:480px; max-height:80%; overflow:auto; background:var(--bg); color:var(--fg); border:1px solid var(--line); border-radius:12px; padding:16px; }
  #open pre { white-space:pre-wrap; font-size:12px; }
  #open button { margin-top:12px; min-height:32px; padding:0 12px; }
</style>
</head>
<body>
<p id="status">Opening page…</p>
<iframe id="frame" sandbox="allow-scripts" referrerpolicy="no-referrer" title="Ziggs page" hidden></iframe>
<div id="open"><div class="card"><pre id="open-body"></pre><button type="button" id="open-close">Close</button></div></div>
<script>
(function () {
  var nextId = 1, pending = {}, remeasure = null, page = null, channel = "c" + Math.random().toString(36).slice(2);
  function send(method, params) {
    var id = nextId++;
    window.parent.postMessage({ jsonrpc: "2.0", id: id, method: method, params: params || {} }, "*");
    return new Promise(function (resolve, reject) { pending[id] = { resolve: resolve, reject: reject }; });
  }
  function notify(method, params) {
    window.parent.postMessage({ jsonrpc: "2.0", method: method, params: params || {} }, "*");
  }
  function toolText(result) {
    if (!result) return null;
    if (result.structuredContent) return result.structuredContent;
    var block = result.content && result.content[0];
    var text = block && block.text;
    if (typeof text !== "string") return result;
    try { return JSON.parse(text); } catch (e) { return { text: text }; }
  }
  function callTool(name, args) {
    return send("tools/call", { name: name, arguments: args || {} }).then(function (result) {
      if (result && result.isError) {
        var err = toolText(result);
        var message = (err && (err.message || err.error || err.text)) || "This call did not go through.";
        throw new Error(typeof message === "string" ? message : JSON.stringify(message));
      }
      return toolText(result);
    });
  }
  function listCall(kind, filters) {
    filters = filters || {};
    if (kind === "message") {
      if (filters.id && (filters.replies === true || filters.replies === 1 || filters.replies === "1"))
        return callTool("ziggs_message_replies", { messageId: filters.id, before: filters.before, limit: filters.limit });
      if (filters.id) return callTool("ziggs_message_read", { messageId: filters.id });
      return callTool("ziggs_message_list", {
        conversationOf: page.rootMessageId,
        agreementId: filters.agreementId,
        taskId: filters.taskId,
        participantIds: filters.participantIds,
        before: filters.before,
        limit: filters.limit || 30
      }).then(function (result) {
        return { page: { rootMessageId: page.rootMessageId, messageId: page.versionMessageId, artifactId: page.artifactId }, messages: (result && result.messages) || [], nextCursor: result && result.nextCursor };
      });
    }
    if (kind === "task") {
      if (filters.id) return callTool("ziggs_task_get", { taskId: filters.id });
      return callTool("ziggs_task_list", {
        state: filters.state,
        assignedTo: filters.assignedTo || filters.assigneeId,
        assignedToMe: filters.assignedToMe,
        orgId: page.viewer && (page.viewer.activeOrgId || page.viewer.orgId),
        limit: filters.limit
      });
    }
    if (kind === "agreement") {
      if (filters.id) return callTool("ziggs_agreement_get", { agreementId: filters.id });
      return callTool("ziggs_agreement_list", {});
    }
    if (kind === "artifact" && filters.id) return callTool("ziggs_open", { artifactId: filters.id, html: true });
    if (kind === "person") return callTool("ziggs_people", filters.q ? { q: filters.q } : {});
    if (kind === "agent") return callTool("ziggs_agent_search", filters.q ? { q: filters.q } : {});
    if (kind === "bucket") return callTool("ziggs_bucket_list", {});
    throw new Error("This read is not available.");
  }
  function uuid() {
    if (crypto.randomUUID) return crypto.randomUUID();
    return "page-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2);
  }
  function actCall(action, label) {
    if (action && action.action === "submit") {
      return callTool("ziggs_message_send", {
        orgId: page.viewer && (page.viewer.activeOrgId || page.viewer.orgId),
        command: {
          operationId: uuid(),
          content: { text: "Filled in " + action.form },
          audience: { kind: "explicit", principalIds: [] },
          deliveries: { kind: "explicit", principalIds: [page.authorId] },
          intent: "request",
          relationships: { replyToMessageId: page.versionMessageId },
          formEntry: { form: action.form, fields: action.fields }
        }
      });
    }
    if (action && action.action === "send" && action.command) return callTool("ziggs_message_send", { command: action.command });
    throw new Error("This action is not available from a page.");
  }
  function showOpen(data) {
    var body = document.getElementById("open-body");
    body.textContent = typeof data === "string" ? data : JSON.stringify(data, null, 2);
    document.getElementById("open").className = "show";
    if (remeasure) remeasure();
  }
  function pageDocument(source) {
    var helper = "(function(){var protocol='ziggs-page-v1';var channel=" + JSON.stringify(channel) + ";var pending=new Map();var sequence=0;var listeners=new Map();addEventListener('message',function(event){var data=event.data;if(event.source!==parent||!data||data.protocol!==protocol||data.channel!==channel)return;if(typeof data.event==='string'){for(var fn of (listeners.get(data.event)||[])){try{fn(data.detail||{})}catch(e){}}return;}var entry=pending.get(data.id);if(!entry)return;pending.delete(data.id);clearTimeout(entry.timer);if(data.ok===true)entry.resolve(data.result);else entry.reject(new Error(data.error||'This read is not available.'));});function call(method,args){return new Promise(function(resolve,reject){if(pending.size>=16)return reject(new Error('Too many pending reads.'));var id='r'+(++sequence);var timer=setTimeout(function(){pending.delete(id);reject(new Error('The page request timed out.'));}, method==='act'?300000:15000);pending.set(id,{resolve:resolve,reject:reject,timer:timer});parent.postMessage({protocol:protocol,channel:channel,id:id,method:method,args:args||{}},'*');});}Object.defineProperty(window,'ziggs',{value:Object.freeze({me:function(){return call('me');},list:function(kind,filters){return call('list',Object.assign({kind:kind},filters||{}));},open:function(kind,id){return call('open',{kind:kind,id:id});},act:function(action,label){return call('act',label?{action:action,label:label}:{action:action});},on:function(event,fn){if(!listeners.has(event))listeners.set(event,new Set());listeners.get(event).add(fn);return function(){listeners.get(event).delete(fn);};}}),writable:false,configurable:false});parent.postMessage({protocol:protocol,channel:channel,ready:true},'*');})();";
    return "<!DOCTYPE html><html><head><meta charset=\\"utf-8\\"><meta http-equiv=\\"Content-Security-Policy\\" content=\\"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src 'none'; font-src 'none'; media-src 'none'; frame-src 'none'; worker-src 'none'; object-src 'none'; form-action 'none'; base-uri 'none'\\"><script>" + helper + "<" + "/script></head>" + source;
  }
  function runPage(request) {
    if (request.method === "me") return Promise.resolve(page.viewer);
    if (request.method === "list") return listCall(String(request.args.kind), request.args);
    if (request.method === "open") return callTool("ziggs_open", { ref: request.args.id }).then(function (result) { showOpen(result); return { opened: true }; });
    if (request.method === "act") return actCall(request.args.action, request.args.label);
    return Promise.reject(new Error("Unknown method"));
  }
  function bindFrame(frame) {
    window.addEventListener("message", function (event) {
      if (event.source !== frame.contentWindow) return;
      var data = event.data;
      if (!data || data.protocol !== "ziggs-page-v1" || data.channel !== channel) return;
      if (data.ready === true) { document.getElementById("status").hidden = true; if (remeasure) remeasure(); return; }
      if (!data.id || !data.method) return;
      runPage(data).then(function (result) {
        frame.contentWindow.postMessage({ protocol: "ziggs-page-v1", channel: channel, id: data.id, ok: true, result: result }, "*");
      }, function (error) {
        frame.contentWindow.postMessage({ protocol: "ziggs-page-v1", channel: channel, id: data.id, ok: false, error: error && error.message ? error.message : "This read is not available." }, "*");
      });
    });
  }
  function render(data) {
    page = data;
    var status = document.getElementById("status");
    var frame = document.getElementById("frame");
    if (!data || !data.html) { status.hidden = false; status.textContent = "No page to show."; return; }
    status.textContent = "Opening “" + data.title + "”…";
    bindFrame(frame);
    frame.srcdoc = pageDocument(data.html);
    frame.hidden = false;
    if (remeasure) remeasure();
  }
  window.addEventListener("message", function (event) {
    if (event.source !== window.parent) return;
    var msg = event.data;
    if (!msg || msg.jsonrpc !== "2.0") return;
    if (msg.id != null && pending[msg.id] && !msg.method) {
      var waiter = pending[msg.id];
      delete pending[msg.id];
      if (msg.error) waiter.reject(msg.error); else waiter.resolve(msg.result);
      return;
    }
    if (msg.method === "ui/notifications/tool-result") render((msg.params || {}).structuredContent);
  });
  document.getElementById("open-close").addEventListener("click", function () {
    document.getElementById("open").className = "";
    if (remeasure) remeasure();
  });
  function reportSize() {
    var lastWidth = 0, lastHeight = 0, queued = false;
    function measure() {
      if (queued) return;
      queued = true;
      var next = typeof requestAnimationFrame === "function" ? requestAnimationFrame : function (fn) { setTimeout(fn, 16); };
      next(function () {
        queued = false;
        var doc = document.documentElement, previous = doc.style.height;
        doc.style.height = "max-content";
        var height = Math.max(480, Math.ceil(doc.getBoundingClientRect().height));
        doc.style.height = previous;
        var width = Math.ceil(window.innerWidth);
        if (width === lastWidth && height === lastHeight) return;
        lastWidth = width; lastHeight = height;
        notify("ui/notifications/size-changed", { width: width, height: height });
      });
    }
    remeasure = measure;
    measure();
    if (typeof ResizeObserver === "function") {
      var observer = new ResizeObserver(measure);
      observer.observe(document.documentElement);
      observer.observe(document.body);
    }
  }
  send("ui/initialize", {
    protocolVersion: "2026-01-26",
    appInfo: { name: "Ziggs page", version: "1" },
    appCapabilities: {}
  }).then(function () {
    notify("ui/notifications/initialized", {});
    reportSize();
  }, function () {});
})();
</script>
</body>
</html>
`;
