import {
  tbAsciiTable,
  tbAsciiLookup,
  tbDiffLines,
  tbDiffInline,
  tbCreateRegexRunner
} from '../lib/algorithms.js';
import {
  tbEl,
  tbClear,
  tbIcon,
  tbCopyText,
  tbBuildSendToBar
} from '../lib/dom.js';

const TB_RE_EXAMPLES = [
  { name: '邮箱', pattern: '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}', flags: 'g', sample: '联系我：dev@example.com 或 support@icxy.us，其他文字。' },
  { name: '中国手机号', pattern: '1[3-9]\\d{9}', flags: 'g', sample: '电话 13800138000，备用 19912345678，座机 010-12345678 不算。' },
  { name: 'URL 网址', pattern: 'https?' + '://[\\w.-]+(?:\\.[a-z]{2,})(?:/\\S*)?', flags: 'gi', sample: '官网 ' + 'https:' + '//example.com/path?q=1 和 ' + 'http:' + '//test.org 都在这。' },
  { name: 'IPv4 地址', pattern: '\\b(?:\\d{1,3}\\.){3}\\d{1,3}\\b', flags: 'g', sample: '服务器 192.168.1.1 与 10.0.0.255，网关 172.16.0.1。' },
  { name: '日期 YYYY-MM-DD', pattern: '\\b\\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\\d|3[01])\\b', flags: 'g', sample: '从 2026-11-24 到 2026-12-31，非法日期 2026-13-40 不匹配。' },
  { name: '十六进制颜色', pattern: '#(?:[0-9a-fA-F]{3}){1,2}\\b', flags: 'g', sample: '主色 #0e7a5f，背景 #fff，边框 #D8DED9。' },
  { name: '中文字符', pattern: '[\\u4e00-\\u9fa5]+', flags: 'g', sample: 'Hello 世界，这是一段 mixed 文本 123。' },
  { name: '身份证号（18 位）', pattern: '\\b\\d{17}[\\dXx]\\b', flags: 'g', sample: '证件号 11010119900101123X 已脱敏处理，仅作格式演示。' },
  { name: '提取键值对', pattern: '(\\w+)=([^&\\s]+)', flags: 'g', sample: 'a=1&b=hello&mode=test&page=2' },
  { name: '单词边界的词', pattern: '\\bcat\\b', flags: 'gi', sample: 'Cat 在这里，catalog 里也有 cat，但 concatenate 不算。' },
  { name: '金额（元）', pattern: '\\d+(?:\\.\\d{1,2})?\\s*元', flags: 'g', sample: '共 128 元，优惠 12.50 元，运费 0 元。' },
  { name: 'HTML 标签', pattern: '<\\/?[a-zA-Z][^>]*>', flags: 'g', sample: '<p class="x">你好 <b>世界</b></p>' }
];

export const TB_TEXT_TOOLS = [
  {
    id: 'regex',
    category: 'text',
    name: '正则测试',
    enName: 'Regex Tester',
    aliases: ['regex', 'regexp', 'match', 'replace', '正则表达式'],
    summary: 'Web Worker 隔离执行（带 2s ReDoS 超时熔断），支持高亮、分组与替换',
    icon: 'search',
    mount(ctx) {
      const runner = tbCreateRegexRunner(2000);
      const patternEl = tbEl('input', {
        type: 'text',
        className: 'input mono',
        placeholder: '例如：\\b\\d{4}-\\d{2}-\\d{2}\\b'
      });
      const textEl = tbEl('textarea', {
        className: 'textarea mono',
        placeholder: '在这里粘贴要测试的文本'
      });
      const replaceEl = tbEl('input', {
        type: 'text',
        className: 'input mono',
        placeholder: '留空则只看匹配，不做替换（支持 $1、$&）'
      });
      const statusEl = tbEl('div', { className: 'status' });
      const highlightEl = tbEl('pre', { className: 'out', textContent: '（先输入正则表达式）' });
      const matchListEl = tbEl('ol', { className: 'matchlist' });
      const replacedEl = tbEl('pre', { className: 'out', textContent: '（无）' });

      const flagState = { g: true, i: false, m: false, s: false, u: false };
      const flagCheckboxes = {};
      const flagsWrap = tbEl('div', { className: 'opts', style: { margin: '2px 0 0' } }, [
        ['g', 'g 全局'],
        ['i', 'i 忽略大小写'],
        ['m', 'm 多行'],
        ['s', 's 点号匹配换行'],
        ['u', 'u Unicode']
      ].map(([flag, label]) => {
        const cb = tbEl('input', {
          type: 'checkbox',
          checked: flagState[flag],
          onChange: () => {
            flagState[flag] = cb.checked;
            scheduleRun();
          }
        });
        flagCheckboxes[flag] = cb;
        return tbEl('label', {}, [cb, tbEl('span', { textContent: label })]);
      }));

      let debounceTimer = null;
      let runSeq = 0;

      const executeRegex = async () => {
        const mySeq = ++runSeq;
        const pat = patternEl.value;
        const text = textEl.value;
        const repVal = replaceEl.value;
        const flags = Object.keys(flagState).filter((k) => flagState[k]).join('');

        tbClear(matchListEl);
        if (pat === '') {
          statusEl.className = 'status';
          statusEl.textContent = '';
          highlightEl.textContent = '（先输入正则表达式）';
          replacedEl.textContent = '（无）';
          return;
        }

        const res = await runner.run(pat, flags, text, repVal);
        if (mySeq !== runSeq || res.canceled) return;

        if (!res.ok) {
          statusEl.className = 'status show err';
          statusEl.textContent = `✗ ${res.error}`;
          highlightEl.textContent = '（无）';
          replacedEl.textContent = '（无）';
          return;
        }

        if (res.matches.length === 0) {
          statusEl.className = 'status show info';
          statusEl.textContent = '没有匹配。';
          highlightEl.textContent = text || '（文本为空）';
        } else {
          statusEl.className = 'status show ok';
          statusEl.textContent = res.truncated
            ? `✓ 匹配超过 5000 处（已截断显示前 5000 处）。`
            : `✓ 共 ${res.matches.length} 处匹配。`;

          tbClear(highlightEl);
          const frag = document.createDocumentFragment();
          let last = 0;
          for (let i = 0; i < res.matches.length; i += 1) {
            const mm = res.matches[i];
            if (mm.text === '' || mm.index < last) continue;
            if (mm.index > last) {
              frag.appendChild(document.createTextNode(text.slice(last, mm.index)));
            }
            frag.appendChild(tbEl('mark', { textContent: mm.text }));
            last = mm.index + mm.text.length;
          }
          if (last < text.length) {
            frag.appendChild(document.createTextNode(text.slice(last)));
          }
          if (!frag.hasChildNodes()) {
            highlightEl.textContent = '（零宽匹配，共 ' + res.matches.length + ' 处）';
          } else {
            highlightEl.appendChild(frag);
          }

          const listFrag = document.createDocumentFragment();
          const showLimit = Math.min(200, res.matches.length);
          for (let i = 0; i < showLimit; i += 1) {
            const mm = res.matches[i];
            let groups = '';
            if (mm.groups && mm.groups.length > 0) {
              const gs = mm.groups.map((val, idx) => `$${idx + 1}=${val === undefined ? '(未参与)' : val}`);
              groups = ` · ${gs.join('，')}`;
            }
            listFrag.appendChild(tbEl('li', { textContent: `@${mm.index} 「${mm.text}」${groups}` }));
          }
          if (res.matches.length > 200) {
            listFrag.appendChild(tbEl('li', { textContent: `… 其余 ${res.matches.length - 200} 处已省略显示` }));
          }
          matchListEl.appendChild(listFrag);
        }

        if (repVal !== '') {
          replacedEl.textContent = res.replaceError ? `（替换失败：${res.replaceError}）` : (res.replaced || '');
        } else {
          replacedEl.textContent = '（在上方填入替换内容后，这里显示替换结果）';
        }
      };

      const scheduleRun = () => {
        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => { void executeRegex(); }, 90);
      };

      patternEl.addEventListener('input', scheduleRun);
      textEl.addEventListener('input', scheduleRun);
      replaceEl.addEventListener('input', scheduleRun);

      const examplesWrap = tbEl('div', { className: 'examples' }, TB_RE_EXAMPLES.map((ex) => tbEl('button', {
        type: 'button',
        className: 'excard',
        onClick: () => {
          patternEl.value = ex.pattern;
          for (const f of Object.keys(flagState)) {
            const on = ex.flags.indexOf(f) !== -1;
            flagState[f] = on;
            flagCheckboxes[f].checked = on;
          }
          textEl.value = ex.sample;
          void executeRegex();
        }
      }, [
        tbEl('b', { textContent: ex.name }),
        tbEl('span', { textContent: `/${ex.pattern}/${ex.flags}` })
      ])));

      const element = tbEl('div', { className: 'tool-panel' }, [
        tbEl('h2', { textContent: '正则表达式测试' }),
        tbEl('p', { className: 'desc', textContent: '在独立 Web Worker 中执行匹配与替换（2 秒超时自动熔断防卡死），支持全部常见示例一键试用。' }),
        tbEl('div', { className: 'grid2' }, [
          tbEl('div', {}, [
            tbEl('label', { className: 'flabel', textContent: '正则表达式' }),
            patternEl
          ]),
          tbEl('div', {}, [
            tbEl('label', { className: 'flabel', textContent: '标志 Flags' }),
            flagsWrap
          ])
        ]),
        tbEl('label', { className: 'flabel', textContent: '待测文本' }),
        textEl,
        statusEl,
        tbEl('h3', { textContent: '匹配结果' }),
        highlightEl,
        matchListEl,
        tbEl('label', { className: 'flabel', textContent: '替换为（支持 $1、$& 等）' }),
        replaceEl,
        tbEl('div', { className: 'btnrow spread', style: { marginTop: '10px', marginBottom: '4px' } }, [
          tbEl('label', { className: 'flabel', style: { margin: '0' }, textContent: '替换结果' }),
          tbEl('button', {
            type: 'button',
            className: 'btn btn-xs',
            onClick: () => { void tbCopyText(replacedEl.textContent, ctx); }
          }, [tbIcon('copy'), tbEl('span', { textContent: '复制替换结果' })])
        ]),
        replacedEl,
        tbBuildSendToBar(ctx, () => replaceEl.value ? replacedEl.textContent : textEl.value, ['json', 'diff', 'base64', 'url']),
        tbEl('h3', { textContent: '常用示例' }),
        examplesWrap
      ]);

      return {
        element,
        receiveText(text) {
          textEl.value = text;
          void executeRegex();
        }
      };
    }
  },
  {
    id: 'diff',
    category: 'text',
    name: '文本 Diff 对比',
    enName: 'Text Diff',
    aliases: ['diff', 'compare', '对比', '差异'],
    summary: '逐行与行内词元高亮对比两段文本/JSON/配置的增删差异',
    icon: 'diff',
    mount(ctx) {
      const oldEl = tbEl('textarea', {
        className: 'textarea mono',
        style: { minHeight: '140px' },
        placeholder: '粘贴原文本（Old）...'
      });
      const newEl = tbEl('textarea', {
        className: 'textarea mono',
        style: { minHeight: '140px' },
        placeholder: '粘贴新文本（New）...'
      });
      const statsEl = tbEl('div', { className: 'status' });
      const diffView = tbEl('div', { className: 'diff-view' });

      const renderDiff = () => {
        tbClear(diffView);
        if (oldEl.value === '' && newEl.value === '') {
          statsEl.className = 'status';
          statsEl.textContent = '';
          diffView.appendChild(tbEl('div', { className: 'sidebar-empty', textContent: '输入或粘贴两段文本，即可实时查看行级与词元级差异。' }));
          return;
        }
        const res = tbDiffLines(oldEl.value, newEl.value);
        statsEl.className = res.stats.added === 0 && res.stats.removed === 0 ? 'status show ok' : 'status show info';
        statsEl.textContent = res.stats.added === 0 && res.stats.removed === 0
          ? `✓ 两段文本完全一致（共 ${res.stats.unchanged} 行）`
          : `新增 +${res.stats.added} 行 · 删除 -${res.stats.removed} 行 · 未变 ${res.stats.unchanged} 行`;

        const frag = document.createDocumentFragment();
        const rows = res.rows;
        for (let i = 0; i < rows.length; i += 1) {
          const row = rows[i];
          // Pair adjacent del + add for inline word-level highlighting
          if (row.type === 'del' && i + 1 < rows.length && rows[i + 1].type === 'add') {
            const nextRow = rows[i + 1];
            const inline = tbDiffInline(row.text, nextRow.text);

            const delLine = tbEl('div', { className: 'diff-row diff-del' }, [
              tbEl('span', { className: 'diff-ln', textContent: row.oldLine ?? '' }),
              tbEl('span', { className: 'diff-ln', textContent: '' }),
              tbEl('span', { className: 'diff-sign', textContent: '-' }),
              tbEl('span', { className: 'diff-code' }, inline.oldSegs.map((seg) => (
                seg.type === 'del'
                  ? tbEl('mark', { className: 'diff-inline-del', textContent: seg.text })
                  : document.createTextNode(seg.text)
              )))
            ]);
            const addLine = tbEl('div', { className: 'diff-row diff-add' }, [
              tbEl('span', { className: 'diff-ln', textContent: '' }),
              tbEl('span', { className: 'diff-ln', textContent: nextRow.newLine ?? '' }),
              tbEl('span', { className: 'diff-sign', textContent: '+' }),
              tbEl('span', { className: 'diff-code' }, inline.newSegs.map((seg) => (
                seg.type === 'add'
                  ? tbEl('mark', { className: 'diff-inline-add', textContent: seg.text })
                  : document.createTextNode(seg.text)
              )))
            ]);
            frag.appendChild(delLine);
            frag.appendChild(addLine);
            i += 1;
          } else {
            const cls = row.type === 'add' ? 'diff-row diff-add' : (row.type === 'del' ? 'diff-row diff-del' : 'diff-row');
            const sign = row.type === 'add' ? '+' : (row.type === 'del' ? '-' : ' ');
            frag.appendChild(tbEl('div', { className: cls }, [
              tbEl('span', { className: 'diff-ln', textContent: row.oldLine ?? '' }),
              tbEl('span', { className: 'diff-ln', textContent: row.newLine ?? '' }),
              tbEl('span', { className: 'diff-sign', textContent: sign }),
              tbEl('span', { className: 'diff-code', textContent: row.text })
            ]));
          }
        }
        diffView.appendChild(frag);
      };

      oldEl.addEventListener('input', renderDiff);
      newEl.addEventListener('input', renderDiff);
      renderDiff();

      const element = tbEl('div', { className: 'tool-panel' }, [
        tbEl('h2', { textContent: '文本 Diff 对比器' }),
        tbEl('p', { className: 'desc', textContent: '对比两段配置、JSON 或代码片段，自动标注行号与行内词元差异。' }),
        tbEl('div', { className: 'grid2' }, [
          tbEl('div', {}, [tbEl('label', { className: 'flabel', textContent: '原文本 (Old)' }), oldEl]),
          tbEl('div', {}, [tbEl('label', { className: 'flabel', textContent: '新文本 (New)' }), newEl])
        ]),
        tbEl('div', { className: 'btnrow' }, [
          tbEl('button', {
            type: 'button',
            className: 'btn',
            onClick: () => {
              const t = oldEl.value;
              oldEl.value = newEl.value;
              newEl.value = t;
              renderDiff();
            }
          }, [tbIcon('swap'), tbEl('span', { textContent: '左右交换' })]),
          tbEl('button', {
            type: 'button',
            className: 'btn',
            textContent: '清空',
            onClick: () => {
              oldEl.value = '';
              newEl.value = '';
              renderDiff();
            }
          })
        ]),
        statsEl,
        diffView,
        tbBuildSendToBar(ctx, () => newEl.value || oldEl.value, ['json', 'regex', 'hash'])
      ]);

      return {
        element,
        receiveText(text) {
          if (!oldEl.value) {
            oldEl.value = text;
          } else {
            newEl.value = text;
          }
          renderDiff();
        }
      };
    }
  },
  {
    id: 'ascii',
    category: 'text',
    name: 'ASCII 查询',
    enName: 'ASCII Lookup & Table',
    aliases: ['ascii', 'char', 'hex', '码表'],
    summary: '字符 / Dec / Hex / Oct 互查及完整 0–127 码表筛选',
    icon: 'table',
    mount(ctx) {
      const queryEl = tbEl('input', {
        type: 'text',
        className: 'input mono',
        style: { flex: '1', minWidth: '160px' },
        placeholder: '例如：A 或 65 或 0x41 或 101'
      });
      const statusEl = tbEl('div', { className: 'status' });
      const detailEl = tbEl('div', { className: 'ascii-detail' });
      const searchEl = tbEl('input', {
        type: 'search',
        className: 'input',
        placeholder: '例如：space、LF、删除'
      });
      const tbodyEl = tbEl('tbody');
      let filter = 'all';

      const runLookup = () => {
        tbClear(detailEl);
        const res = tbAsciiLookup(queryEl.value);
        if (res.empty) {
          statusEl.className = 'status';
          statusEl.textContent = '';
          return;
        }
        if (!res.ok) {
          statusEl.className = 'status show err';
          statusEl.textContent = res.error;
          return;
        }
        if (res.notice) {
          statusEl.className = 'status show info';
          statusEl.textContent = res.notice;
        } else {
          statusEl.className = 'status';
          statusEl.textContent = '';
        }
        const frag = document.createDocumentFragment();
        for (let i = 0; i < res.cells.length; i += 1) {
          const [label, val] = res.cells[i];
          frag.appendChild(tbEl('div', { className: 'cell', onClick: () => { void tbCopyText(val, ctx); } }, [
            tbEl('small', { textContent: label }),
            tbEl('b', { textContent: val })
          ]));
        }
        detailEl.appendChild(frag);
      };

      const renderTable = () => {
        tbClear(tbodyEl);
        const rows = tbAsciiTable(filter, searchEl.value);
        if (rows.length === 0) {
          tbodyEl.appendChild(tbEl('tr', {}, [
            tbEl('td', { colSpan: '5', style: { color: 'var(--muted)' }, textContent: '没有符合条件的条目。' })
          ]));
          return;
        }
        const frag = document.createDocumentFragment();
        for (let i = 0; i < rows.length; i += 1) {
          const r = rows[i];
          frag.appendChild(tbEl('tr', {}, [
            tbEl('td', { className: 'mono', textContent: String(r.dec) }),
            tbEl('td', { className: 'mono', textContent: r.hex }),
            tbEl('td', { className: 'mono col-oct', textContent: r.oct }),
            tbEl('td', { className: 'ch', textContent: r.display }),
            tbEl('td', { textContent: r.name })
          ]));
        }
        tbodyEl.appendChild(frag);
      };

      queryEl.addEventListener('input', runLookup);
      searchEl.addEventListener('input', renderTable);
      renderTable();

      const filterOpts = tbEl('div', { className: 'opts' }, [
        ['all', '全部'],
        ['printable', '可打印（32–126）'],
        ['control', '控制字符（0–31, 127）'],
        ['digit', '数字 0–9'],
        ['letter', '字母 A–Z a–z']
      ].map(([val, label], idx) => tbEl('label', {}, [
        tbEl('input', {
          type: 'radio',
          name: 'tbAsciiFilter',
          checked: idx === 0,
          onChange: () => {
            filter = val;
            renderTable();
          }
        }),
        tbEl('span', { textContent: label })
      ])));

      const element = tbEl('div', { className: 'tool-panel' }, [
        tbEl('h2', { textContent: 'ASCII 查询与码表' }),
        tbEl('p', { className: 'desc', textContent: '输入字符、十进制、0x 十六进制或八进制即刻查询全部表示（点击卡片可复制）。' }),
        tbEl('label', { className: 'flabel', textContent: '查询' }),
        tbEl('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap' } }, [
          queryEl,
          tbEl('button', { type: 'button', className: 'btn primary', textContent: '查询', onClick: runLookup })
        ]),
        statusEl,
        detailEl,
        tbEl('h3', { textContent: 'ASCII 码表（0–127）' }),
        filterOpts,
        tbEl('label', { className: 'flabel', textContent: '按字符或名称筛选' }),
        searchEl,
        tbEl('div', { className: 'tablewrap', style: { marginTop: '10px', maxHeight: '480px', overflow: 'auto' } }, [
          tbEl('table', { className: 'ascii' }, [
            tbEl('thead', {}, [
              tbEl('tr', {}, [
                tbEl('th', { className: 'mono', textContent: 'Dec' }),
                tbEl('th', { className: 'mono', textContent: 'Hex' }),
                tbEl('th', { className: 'mono col-oct', textContent: 'Oct' }),
                tbEl('th', { textContent: '字符' }),
                tbEl('th', { textContent: '名称 / 说明' })
              ])
            ]),
            tbodyEl
          ])
        ])
      ]);

      return {
        element,
        receiveText(text) {
          queryEl.value = text.slice(0, 12);
          runLookup();
        }
      };
    }
  }
];
