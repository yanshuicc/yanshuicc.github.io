/* ============================================================
   table.js — 正文表格的列宽配置与横向滚动容器
   ------------------------------------------------------------
   用法：在 Markdown 表格的上一行写一条 HTML 注释即可

     <!-- table: 14% 22% auto -->                 按列序给宽度
     <!-- table: 档位=14%, 型号=22%, 特点=auto -->  按表头名给宽度
     <!-- table: compact -->                       紧凑模式

   宽度写法：
     18       → 18%（纯数字等同于百分比）
     18%      → 百分比
     120px    → 固定像素（超宽时表格内部横向滚动）
     auto     → 自适应剩余空间（或按内容撑开）
   未写宽度 / 未写指令 → table-layout: auto，各列按文字长短自动适配
   ============================================================ */
(function () {
    'use strict';

    var KEYWORDS = { compact: true };
    var NUM_RE = /^\d+(\.\d+)?$/;
    var UNIT_RE = /^\d+(\.\d+)?(px|em|rem|%|ch|vw|vh|ex|pt)$/i;

    /* 拆指令：逗号 / 分号 / 竖线 / 顿号 / 空格均可作分隔 */
    function tokenize(spec) {
        return spec.split(/[,;|、，／\s]+/).filter(function (t) { return t.length > 0; });
    }

    /* 单个宽度值归一化，无法识别返回 null */
    function toWidth(token) {
        var s = String(token).trim().toLowerCase();
        if (s === 'auto' || s === '-') return 'auto';
        if (NUM_RE.test(s)) return parseFloat(s) + '%';
        if (UNIT_RE.test(s)) return s;
        return null;
    }

    /* 读取表格前的注释指令；也支持 <table data-cols="18%,22%,auto"> */
    function readDirective(table) {
        if (table.getAttribute && table.getAttribute('data-cols')) {
            return table.getAttribute('data-cols');
        }
        var node = table.previousSibling;
        while (node) {
            if (node.nodeType === 3) {                 /* 空白文本节点 */
                if (node.nodeValue.trim()) return null;
                node = node.previousSibling;
                continue;
            }
            if (node.nodeType === 8) {                 /* 注释节点 */
                var text = node.nodeValue.trim();
                var m = text.match(/^(?:table|cols?|table-cols?)\s*[:：]\s*([\s\S]+)$/i);
                return m ? m[1].trim() : null;
            }
            return null;
        }
        return null;
    }

    /* 表格实际列数（展开 colspan） */
    function columnCount(table) {
        var max = 0;
        for (var i = 0; i < table.rows.length; i++) {
            var n = 0;
            var cells = table.rows[i].cells;
            for (var j = 0; j < cells.length; j++) {
                n += cells[j].colSpan || 1;
            }
            if (n > max) max = n;
        }
        return max;
    }

    /* 表头名归一：去掉标签与所有空白，这样「处理器<br>制程」和
       「处理器制程」写成同一条指令都能对上 */
    function cleanName(s) {
        return (s || '').replace(/<[^>]*>/g, '').replace(/[\s\u00a0]+/g, '');
    }

    /* 表头文字，用于「表头名=宽度」的写法 */
    function headerNames(table) {
        var names = [];
        var row = table.tHead && table.tHead.rows[0];
        if (row) {
            for (var i = 0; i < row.cells.length; i++) {
                var cell = row.cells[i];
                var text = cleanName(cell.textContent);
                for (var k = 0; k < (cell.colSpan || 1); k++) names.push(text);
            }
        }
        return names;
    }

    /* 解析指令 → { widths: [], flags: {} } */
    function resolve(spec, names) {
        var tokens = tokenize(spec);
        var flags = {};
        var named = {};
        var queue = [];

        tokens.forEach(function (t) {
            var low = t.toLowerCase();
            if (KEYWORDS[low]) { flags[low] = true; return; }

            var eq = t.match(/^([^=:：]+)[=:：](.+)$/);
            if (eq) {
                var w = toWidth(eq[2]);
                if (w) named[cleanName(eq[1])] = w;
                return;
            }
            var w2 = toWidth(t);
            if (w2) queue.push(w2);
        });

        var widths = names.map(function (name, i) {
            if (name && named[name]) return named[name];
            return queue[i] || null;
        });

        /* 百分比总和超过 100 时按比例归一，避免列被挤爆 */
        var given = widths.filter(function (w) { return !!w; });
        var allPct = given.length > 0 && given.every(function (w) { return /%$/.test(w); });
        if (allPct) {
            var sum = given.reduce(function (a, w) { return a + parseFloat(w); }, 0);
            if (sum > 100) {
                widths = widths.map(function (w) {
                    return w ? Math.round(parseFloat(w) / sum * 10000) / 100 + '%' : w;
                });
            }
        }

        return { widths: widths, flags: flags };
    }

    /* 写入 <colgroup> 并切换为固定布局 */
    function applyCols(table, cfg, count) {
        var widths = cfg.widths.slice(0, count);
        while (widths.length < count) widths.push(null);

        var hasFixed = widths.some(function (w) { return !!w && w !== 'auto'; });
        if (cfg.flags.compact) table.classList.add('is-compact');
        if (!hasFixed) return;

        var old = table.querySelector('colgroup');
        if (old && old.parentNode === table) table.removeChild(old);

        var cg = document.createElement('colgroup');
        widths.forEach(function (w) {
            var col = document.createElement('col');
            if (w && w !== 'auto') col.style.width = w;
            cg.appendChild(col);
        });
        table.insertBefore(cg, table.firstChild);
        table.classList.add('cols-fixed');
    }

    /* 套一层横向滚动容器，保证窄屏不撑破版心 */
    function wrapTable(table) {
        var parent = table.parentNode;
        if (parent && parent.classList && parent.classList.contains('table-wrap')) {
            return parent;
        }
        var wrap = document.createElement('div');
        wrap.className = 'table-wrap';
        wrap.setAttribute('role', 'region');
        wrap.setAttribute('aria-label', '表格，可横向滚动');
        parent.insertBefore(wrap, table);
        wrap.appendChild(table);
        return wrap;
    }

    /* 内容超出时允许键盘聚焦滚动，未超出则不抢 Tab */
    function syncScroll(wrap) {
        if (wrap.scrollWidth > wrap.clientWidth + 1) {
            wrap.classList.add('is-scrollable');
            wrap.setAttribute('tabindex', '0');
        } else {
            wrap.classList.remove('is-scrollable');
            wrap.removeAttribute('tabindex');
        }
    }

    /* 逐列判断：内容短的列让它整行显示，宽度让给文字多的列，
       避免「…顶级旗」+「舰」「苹果 A20」+「Pro」这类孤字折行 */
    var measureCtx = null;
    function textWidth(el, text) {
        if (!text) return 0;
        var style = window.getComputedStyle(el);
        if (!measureCtx) {
            var canvas = document.createElement('canvas');
            measureCtx = canvas.getContext && canvas.getContext('2d');
            if (!measureCtx) return 0;
        }
        measureCtx.font = style.font || (style.fontSize + ' ' + style.fontFamily);
        return measureCtx.measureText(text).width;
    }

    /* 单元格内可能有多个 <br> 行：按「最长的一行」量宽度，
       否则会把几行拼成一行来算，列宽被无谓撑大 */
    var scratchDiv = null;
    function cellLines(cell) {
        var raw = (cell.textContent || '').replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '');
        if (!cell.querySelector || !cell.querySelector('br')) return [raw];

        if (!scratchDiv) scratchDiv = document.createElement('div');
        scratchDiv.innerHTML = cell.innerHTML.replace(/<br\s*\/?>/gi, '\n');
        var flat = (scratchDiv.textContent || '').replace(/[ \t]+/g, ' ');
        return flat.split('\n').map(function (s) {
            return s.replace(/^\s+|\s+$/g, '');
        });
    }

    function fitColumns(table, count) {
        var body = table.tBodies[0];
        if (!body || !body.rows.length) return;

        var width = table.clientWidth;
        if (!width) return;
        /* 窄屏空间不够，硬撑短列会把长文字列挤成一字一行，直接放弃 */
        if (width < 620) return;

        var need = [];
        var pad = 0;

        function scan(row) {
            for (var c = 0; c < row.cells.length; c++) {
                var cell = row.cells[c];
                if ((cell.colSpan || 1) > 1 || (cell.rowSpan || 1) > 1) return false;
                var lines = cellLines(cell);
                if (!pad) {
                    var s = window.getComputedStyle(cell);
                    pad = (parseFloat(s.paddingLeft) || 0) + (parseFloat(s.paddingRight) || 0);
                }
                for (var L = 0; L < lines.length; L++) {
                    if (!lines[L]) continue;
                    var w = textWidth(cell, lines[L]);
                    if (!need[c] || w > need[c]) need[c] = w;
                }
            }
            return true;
        }

        /* 有合并单元格的表格不猜列宽 */
        if (table.tHead) {
            for (var h = 0; h < table.tHead.rows.length; h++) {
                if (!scan(table.tHead.rows[h])) return;
            }
        }
        for (var i = 0; i < body.rows.length; i++) {
            if (!scan(body.rows[i])) return;
        }

        /* 文字最多的那一列负责折行，其余列都给它撑到一行 */
        var flex = -1;
        var maxNeed = 0;
        for (var f = 0; f < count; f++) {
            if (need[f] && need[f] > maxNeed) { maxNeed = need[f]; flex = f; }
        }

        var budget = width * 0.8;
        var marked = [];
        var sum = 0;
        var order = [];
        for (var k = 0; k < count; k++) {
            if (k === flex || !need[k]) continue;
            order.push(k);
        }
        order.sort(function (a, b) { return need[b] - need[a]; });

        for (var o = 0; o < order.length; o++) {
            var cost = need[order[o]] + pad;
            if (sum + cost <= budget) { marked.push(order[o]); sum += cost; }
        }
        if (!marked.length) return;

        function apply(row) {
            for (var m = 0; m < marked.length; m++) {
                var cell = row.cells[marked[m]];
                if (cell) cell.style.whiteSpace = 'nowrap';
            }
        }
        if (table.tHead) {
            for (var t = 0; t < table.tHead.rows.length; t++) apply(table.tHead.rows[t]);
        }
        for (var r = 0; r < body.rows.length; r++) apply(body.rows[r]);
    }

    function enhance(table) {
        var count = columnCount(table);
        if (!count) return;

        var spec = readDirective(table);
        var wrap = wrapTable(table);

        if (spec) {
            applyCols(table, resolve(spec, headerNames(table)), count);
        }
        if (!table.classList.contains('cols-fixed')) {
            fitColumns(table, count);
        }
        /* 列多又窄：宁可横向滚动，也别把每列压成几个字 */
        if (count >= 3 && wrap.clientWidth && wrap.clientWidth < 520) {
            table.classList.add('min-table');
        }
        syncScroll(wrap);
    }

    function init() {
        var tables = document.querySelectorAll('.entry table');
        Array.prototype.forEach.call(tables, enhance);

        var wraps = document.querySelectorAll('.table-wrap');
        var timer = null;
        function refresh() {
            clearTimeout(timer);
            timer = setTimeout(function () {
                Array.prototype.forEach.call(wraps, syncScroll);
            }, 120);
        }
        window.addEventListener('resize', refresh);

        if (typeof ResizeObserver === 'function') {
            var ro = new ResizeObserver(refresh);
            Array.prototype.forEach.call(wraps, function (w) { ro.observe(w); });
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
