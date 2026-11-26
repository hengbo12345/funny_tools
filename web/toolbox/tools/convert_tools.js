import {
  tbParseTimestamp,
  tbConvertRadix,
  tbParseColor
} from '../lib/algorithms.js';
import {
  tbEl,
  tbClear,
  tbCopyText
} from '../lib/dom.js';

export const TB_CONVERT_TOOLS = [
  {
    id: 'timestamp',
    category: 'convert',
    name: '时间戳与时区',
    enName: 'Timestamp & Timezone',
    aliases: ['time', 'unix', 'epoch', 'date', 'timezone', '时间戳', '日期'],
    summary: '实时 Unix 时钟、秒/毫秒/ISO 自动识别转换与多时区对照',
    icon: 'clock',
    mount(ctx) {
      let paused = false;
      const nowSecEl = tbEl('code', { className: 'mono', textContent: '' });
      const nowMsEl = tbEl('code', { className: 'mono', textContent: '' });
      const nowIsoEl = tbEl('code', { className: 'mono', textContent: '' });

      const updateClock = () => {
        if (paused) return;
        const now = Date.now();
        nowSecEl.textContent = String(Math.floor(now / 1000));
        nowMsEl.textContent = String(now);
        nowIsoEl.textContent = new Date(now).toISOString();
      };
      updateClock();
      setInterval(updateClock, 1000);

      const inputEl = tbEl('input', {
        type: 'text',
        className: 'input mono',
        placeholder: '输入 Unix 秒/毫秒、ISO-8601 或 YYYY-MM-DD HH:mm:ss'
      });
      const statusEl = tbEl('div', { className: 'status' });
      const resultHost = tbEl('div');

      const renderParsed = () => {
        tbClear(resultHost);
        const val = inputEl.value.trim();
        if (!val) {
          statusEl.className = 'status';
          statusEl.textContent = '';
          return;
        }
        const res = tbParseTimestamp(val);
        if (!res.ok) {
          statusEl.className = 'status show err';
          statusEl.textContent = res.error;
          return;
        }
        statusEl.className = 'status show ok';
        statusEl.textContent = `已识别为：${res.detected} · 距今：${res.relative}`;

        const rows = [
          ['Unix 秒 (s)', String(res.sec)],
          ['Unix 毫秒 (ms)', String(res.ms)],
          ['ISO-8601 (UTC)', res.iso],
          ['本地时间', res.local],
          ...res.zones.map((z) => [z.label, z.value])
        ];
        resultHost.appendChild(tbEl('div', { className: 'kv-grid' }, rows.map(([k, v]) => tbEl('div', {
          className: 'kv-item clickable',
          onClick: () => { void tbCopyText(v, ctx); }
        }, [
          tbEl('span', { className: 'kv-key', textContent: k }),
          tbEl('span', { className: 'kv-val mono', textContent: v })
        ]))));
      };
      inputEl.addEventListener('input', renderParsed);

      const pauseBtn = tbEl('button', {
        type: 'button',
        className: 'btn btn-xs',
        textContent: '暂停',
        onClick: () => {
          paused = !paused;
          pauseBtn.textContent = paused ? '继续' : '暂停';
          if (!paused) updateClock();
        }
      });

      const element = tbEl('div', { className: 'tool-panel' }, [
        tbEl('h2', { textContent: '时间戳与多时区转换' }),
        tbEl('p', { className: 'desc', textContent: '自动识别 10 位秒、13 位毫秒、16 位微秒或日期字符串，点击任意结果即可复制。' }),
        tbEl('div', { className: 'card-sub', style: { marginBottom: '14px' } }, [
          tbEl('div', { className: 'card-sub-head' }, [
            tbEl('strong', { textContent: '当前实时时间' }),
            pauseBtn
          ]),
          tbEl('div', { className: 'kv-grid', style: { marginTop: '8px' } }, [
            tbEl('div', { className: 'kv-item clickable', onClick: () => { void tbCopyText(nowSecEl.textContent, ctx); } }, [
              tbEl('span', { className: 'kv-key', textContent: 'Unix 秒' }),
              nowSecEl
            ]),
            tbEl('div', { className: 'kv-item clickable', onClick: () => { void tbCopyText(nowMsEl.textContent, ctx); } }, [
              tbEl('span', { className: 'kv-key', textContent: 'Unix 毫秒' }),
              nowMsEl
            ]),
            tbEl('div', { className: 'kv-item clickable', onClick: () => { void tbCopyText(nowIsoEl.textContent, ctx); } }, [
              tbEl('span', { className: 'kv-key', textContent: 'ISO-8601' }),
              nowIsoEl
            ])
          ])
        ]),
        tbEl('label', { className: 'flabel', textContent: '输入要转换的时间戳或日期' }),
        tbEl('div', { className: 'btnrow', style: { marginTop: '0' } }, [
          tbEl('div', { style: { flex: '1', minWidth: '220px' } }, [inputEl]),
          tbEl('button', {
            type: 'button',
            className: 'btn',
            textContent: '填入当前秒',
            onClick: () => {
              inputEl.value = String(Math.floor(Date.now() / 1000));
              renderParsed();
            }
          }),
          tbEl('button', {
            type: 'button',
            className: 'btn',
            textContent: '填入当前 ISO',
            onClick: () => {
              inputEl.value = new Date().toISOString();
              renderParsed();
            }
          })
        ]),
        statusEl,
        resultHost
      ]);

      return {
        element,
        receiveText(text) {
          inputEl.value = text.trim();
          renderParsed();
        }
      };
    }
  },
  {
    id: 'radix_color',
    category: 'convert',
    name: '进制与颜色转换',
    enName: 'Radix & Color Converter',
    aliases: ['radix', 'binary', 'hex', 'octal', 'color', 'rgb', 'hsl', '进制', '颜色'],
    summary: '任意大整数 2/8/10/16 进制同步互转 + HEX/RGB/HSL 颜色与对比度计算',
    icon: 'palette',
    mount(ctx) {
      // Radix section
      const radixInputs = {};
      const radixStatus = tbEl('div', { className: 'status' });
      const syncRadix = (sourceBase) => {
        const raw = radixInputs[sourceBase].value;
        const res = tbConvertRadix(raw, sourceBase);
        if (res.empty) {
          radixStatus.className = 'status';
          radixStatus.textContent = '';
          for (const b of [2, 8, 10, 16]) {
            if (b !== sourceBase) radixInputs[b].value = '';
          }
          return;
        }
        if (!res.ok) {
          radixStatus.className = 'status show err';
          radixStatus.textContent = res.error;
          return;
        }
        radixStatus.className = 'status';
        radixStatus.textContent = '';
        if (sourceBase !== 2) radixInputs[2].value = res.bin;
        if (sourceBase !== 8) radixInputs[8].value = res.oct;
        if (sourceBase !== 10) radixInputs[10].value = res.dec;
        if (sourceBase !== 16) radixInputs[16].value = res.hex;
      };

      const radixGrid = tbEl('div', { className: 'grid2' }, [
        [10, '十进制 (Dec)', '例如：255 或 -1024'],
        [16, '十六进制 (Hex)', '例如：FF 或 0xFF'],
        [2, '二进制 (Bin)', '例如：11111111 或 0b1010'],
        [8, '八进制 (Oct)', '例如：377 或 0o755']
      ].map(([base, label, ph]) => {
        const inp = tbEl('input', {
          type: 'text',
          className: 'input mono',
          placeholder: ph,
          onInput: () => syncRadix(base)
        });
        radixInputs[base] = inp;
        return tbEl('div', {}, [
          tbEl('div', { className: 'card-sub-head' }, [
            tbEl('label', { className: 'flabel', style: { margin: '0' }, textContent: label }),
            tbEl('button', {
              type: 'button',
              className: 'btn btn-xs',
              textContent: '复制',
              onClick: () => { void tbCopyText(inp.value, ctx); }
            })
          ]),
          inp
        ]);
      }));

      // Color section
      const colorInput = tbEl('input', {
        type: 'text',
        className: 'input mono',
        value: '#0e7a5f',
        placeholder: '#0e7a5f / rgb(14,122,95) / hsl(165,79%,27%)'
      });
      const colorPicker = tbEl('input', {
        type: 'color',
        className: 'color-native',
        value: '#0e7a5f'
      });
      const colorSwatch = tbEl('div', { className: 'color-swatch' });
      const colorStatus = tbEl('div', { className: 'status' });
      const colorResults = tbEl('div');

      const updateColor = (fromPicker = false) => {
        tbClear(colorResults);
        const val = fromPicker ? colorPicker.value : colorInput.value;
        if (fromPicker) colorInput.value = val;
        const res = tbParseColor(val);
        if (!res.ok) {
          colorStatus.className = 'status show err';
          colorStatus.textContent = res.error;
          return;
        }
        colorStatus.className = 'status';
        colorStatus.textContent = '';
        colorPicker.value = res.hex.toLowerCase();
        colorSwatch.style.background = res.rgba;

        const items = [
          ['HEX', res.hex],
          ['HEX (Alpha)', res.hex8],
          ['RGB', res.rgb],
          ['RGBA', res.rgba],
          ['HSL', res.hsl],
          ['WCAG 对比度', `白字 ${res.contrastWhite}:1 · 黑字 ${res.contrastBlack}:1`]
        ];
        colorResults.appendChild(tbEl('div', { className: 'kv-grid' }, items.map(([k, v]) => tbEl('div', {
          className: 'kv-item clickable',
          onClick: () => { void tbCopyText(v, ctx); }
        }, [
          tbEl('span', { className: 'kv-key', textContent: k }),
          tbEl('span', { className: 'kv-val mono', textContent: v })
        ]))));
      };
      colorInput.addEventListener('input', () => updateColor(false));
      colorPicker.addEventListener('input', () => updateColor(true));
      updateColor(false);

      const element = tbEl('div', { className: 'tool-panel' }, [
        tbEl('h2', { textContent: '进制与颜色转换器' }),
        tbEl('p', { className: 'desc', textContent: '支持任意精度整数 2/8/10/16 进制同步互转，以及 HEX / RGB / HSL 颜色与 WCAG 对比度测算。' }),
        tbEl('h3', { style: { marginTop: '0' }, textContent: '进制转换（BigInt 任意精度）' }),
        radixGrid,
        radixStatus,
        tbEl('h3', { textContent: '颜色格式与对比度' }),
        tbEl('div', { className: 'color-bar' }, [
          colorPicker,
          colorSwatch,
          tbEl('div', { style: { flex: '1', minWidth: '180px' } }, [colorInput])
        ]),
        colorStatus,
        colorResults
      ]);

      return {
        element,
        receiveText(text) {
          const t = text.trim();
          if (/^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(t) || /^(rgb|hsl)/i.test(t)) {
            colorInput.value = t;
            updateColor(false);
          } else {
            radixInputs[10].value = t;
            syncRadix(10);
          }
        }
      };
    }
  }
];
