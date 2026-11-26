import {
  StreamingMD5,
  tbMd5Text,
  tbDigestWebCrypto,
  tbGenerateUuidV4,
  tbGenerateUuidV7,
  tbGenerateNanoId,
  tbGenerateRandomHex,
  tbGenerateRandomBase64
} from '../lib/algorithms.js';
import {
  createQrMatrix,
  detectQrMode
} from '../vendor/qrcode.js';
import {
  tbEl,
  tbClear,
  tbIcon,
  tbCopyText,
  tbDownloadDataUrl
} from '../lib/dom.js';

function fmtByteSize(n) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / 1048576).toFixed(2)} MB`;
  return `${(n / 1073741824).toFixed(2)} GB`;
}

export const TB_CRYPTO_TOOLS = [
  {
    id: 'hash',
    category: 'crypto',
    name: '文件与文本哈希',
    enName: 'File & Text Hash',
    aliases: ['hash', 'md5', 'sha256', 'sha1', 'sha512', 'checksum', '校验'],
    summary: '2MB 分块流式计算大文件 MD5（带进度条与取消）及 SHA-1/256/512',
    icon: 'hash',
    mount(ctx) {
      const CHUNK_SIZE = 2 * 1024 * 1024;
      const WEBCRYPTO_MAX_BYTES = 256 * 1024 * 1024;
      let activeJobId = 0;

      const fileInput = tbEl('input', { type: 'file', hidden: true });
      const dropEl = tbEl('div', {
        className: 'drop',
        role: 'button',
        tabIndex: '0',
        onClick: () => fileInput.click(),
        onKeydown: (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            fileInput.click();
          }
        },
        onDragover: (e) => {
          e.preventDefault();
          dropEl.classList.add('over');
        },
        onDragleave: () => dropEl.classList.remove('over'),
        onDrop: (e) => {
          e.preventDefault();
          dropEl.classList.remove('over');
          const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
          if (f) void runFileHash(f);
        }
      }, [
        tbEl('b', { textContent: '点这里选择文件' }),
        tbEl('span', { textContent: '，或把文件拖到这里' }),
        tbEl('br'),
        tbEl('span', { style: { fontSize: '12.5px' }, textContent: '采用 2MB 分块流式计算 MD5，大文件不卡死界面，文件不离开本机' })
      ]);

      const statusEl = tbEl('div', { className: 'status' });
      const progressWrap = tbEl('div', { className: 'progress-wrap', style: { display: 'none' } });
      const progressFill = tbEl('div', { className: 'progress-fill' });
      const progressLabel = tbEl('span', { className: 'meta', textContent: '' });
      const cancelBtn = tbEl('button', {
        type: 'button',
        className: 'btn btn-xs',
        textContent: '取消计算',
        onClick: () => {
          activeJobId += 1;
          progressWrap.style.display = 'none';
          statusEl.className = 'status show info';
          statusEl.textContent = '已取消文件哈希计算。';
        }
      });
      progressWrap.appendChild(tbEl('div', { className: 'progress-track' }, [progressFill]));
      progressWrap.appendChild(tbEl('div', { className: 'btnrow spread', style: { margin: '6px 0 0' } }, [progressLabel, cancelBtn]));

      const resultHost = tbEl('div', { style: { display: 'none' } });
      const fileInfoEl = tbEl('p', { className: 'meta', style: { color: 'var(--ink)', fontSize: '13.5px' } });
      const fileValues = { md5: '', sha1: '', sha256: '', sha512: '' };
      const fileCodeEls = {};

      const makeHashRow = (label, key, storeObj, codeMap) => {
        const codeEl = tbEl('code', { textContent: '—' });
        codeMap[key] = codeEl;
        return tbEl('div', { className: 'hashrow' }, [
          tbEl('div', { className: 'hlabel', textContent: label }),
          tbEl('div', { className: 'hashval' }, [
            codeEl,
            tbEl('button', {
              type: 'button',
              className: 'btn small',
              textContent: '复制',
              onClick: () => { void tbCopyText(storeObj[key], ctx); }
            })
          ])
        ]);
      };

      resultHost.appendChild(fileInfoEl);
      resultHost.appendChild(makeHashRow('MD5', 'md5', fileValues, fileCodeEls));
      resultHost.appendChild(makeHashRow('SHA-1', 'sha1', fileValues, fileCodeEls));
      resultHost.appendChild(makeHashRow('SHA-256', 'sha256', fileValues, fileCodeEls));
      resultHost.appendChild(makeHashRow('SHA-512', 'sha512', fileValues, fileCodeEls));

      const expectedEl = tbEl('input', {
        type: 'text',
        className: 'input mono',
        placeholder: '粘贴预期哈希值（MD5 / SHA-1 / SHA-256 / SHA-512），自动比对结果'
      });
      const verifyBadgeEl = tbEl('div', { className: 'status' });

      const textValues = { md5: '', sha1: '', sha256: '', sha512: '' };
      const textCodeEls = {};

      const updateVerifyMatch = () => {
        const target = expectedEl.value.trim().toLowerCase();
        if (!target) {
          verifyBadgeEl.className = 'status';
          verifyBadgeEl.textContent = '';
          return;
        }
        const candidates = [
          ['文件 MD5', fileValues.md5],
          ['文件 SHA-1', fileValues.sha1],
          ['文件 SHA-256', fileValues.sha256],
          ['文件 SHA-512', fileValues.sha512],
          ['文本 MD5', textValues.md5],
          ['文本 SHA-1', textValues.sha1],
          ['文本 SHA-256', textValues.sha256],
          ['文本 SHA-512', textValues.sha512]
        ];
        const hit = candidates.find(([, val]) => val && val.toLowerCase() === target);
        if (hit) {
          verifyBadgeEl.className = 'status show ok';
          verifyBadgeEl.textContent = `✓ 完全匹配：${hit[0]}`;
        } else {
          verifyBadgeEl.className = 'status show err';
          verifyBadgeEl.textContent = '✗ 暂未匹配当前任意已计算哈希值';
        }
      };
      expectedEl.addEventListener('input', updateVerifyMatch);

      async function runFileHash(file) {
        const myJob = ++activeJobId;
        resultHost.style.display = 'block';
        fileInfoEl.textContent = `文件：${file.name} · ${fmtByteSize(file.size)}${file.type ? ` · ${file.type}` : ''}`;
        for (const k of ['md5', 'sha1', 'sha256', 'sha512']) {
          fileValues[k] = '';
          fileCodeEls[k].textContent = '计算中…';
        }
        statusEl.className = 'status show info';
        statusEl.textContent = '正在分块读取并计算哈希…';
        progressWrap.style.display = 'block';
        progressFill.style.width = '0%';
        progressLabel.textContent = `0% (${fmtByteSize(0)} / ${fmtByteSize(file.size)})`;

        try {
          const md5 = new StreamingMD5();
          let offset = 0;
          while (offset < file.size) {
            if (myJob !== activeJobId) return;
            const end = Math.min(offset + CHUNK_SIZE, file.size);
            const sliceBuf = await file.slice(offset, end).arrayBuffer();
            if (myJob !== activeJobId) return;
            md5.update(new Uint8Array(sliceBuf));
            offset = end;
            const pct = file.size > 0 ? Math.round((offset / file.size) * 100) : 100;
            progressFill.style.width = `${pct}%`;
            progressLabel.textContent = `${pct}% (${fmtByteSize(offset)} / ${fmtByteSize(file.size)})`;
            // Yield to event loop so UI stays responsive
            await new Promise((r) => setTimeout(r, 0));
          }

          if (myJob !== activeJobId) return;
          fileValues.md5 = md5.digestHex();
          fileCodeEls.md5.textContent = fileValues.md5;
          progressWrap.style.display = 'none';

          if (file.size > WEBCRYPTO_MAX_BYTES) {
            const skipMsg = `文件超过 ${fmtByteSize(WEBCRYPTO_MAX_BYTES)}，为防止内存溢出已跳过非流式 WebCrypto SHA`;
            for (const k of ['sha1', 'sha256', 'sha512']) {
              fileCodeEls[k].textContent = skipMsg;
            }
          } else {
            const fullBuf = await file.arrayBuffer();
            if (myJob !== activeJobId) return;
            const [s1, s256, s512] = await Promise.all([
              tbDigestWebCrypto('SHA-1', fullBuf),
              tbDigestWebCrypto('SHA-256', fullBuf),
              tbDigestWebCrypto('SHA-512', fullBuf)
            ]);
            if (myJob !== activeJobId) return;
            fileValues.sha1 = s1.ok ? s1.hex : '';
            fileCodeEls.sha1.textContent = s1.ok ? s1.hex : s1.error;
            fileValues.sha256 = s256.ok ? s256.hex : '';
            fileCodeEls.sha256.textContent = s256.ok ? s256.hex : s256.error;
            fileValues.sha512 = s512.ok ? s512.hex : '';
            fileCodeEls.sha512.textContent = s512.ok ? s512.hex : s512.error;
          }

          statusEl.className = 'status';
          statusEl.textContent = '';
          updateVerifyMatch();
        } catch (e) {
          if (myJob !== activeJobId) return;
          progressWrap.style.display = 'none';
          statusEl.className = 'status show err';
          statusEl.textContent = `读取或计算失败：${e instanceof Error ? e.message : String(e)}`;
        }
      }

      fileInput.addEventListener('change', () => {
        if (fileInput.files && fileInput.files[0]) {
          void runFileHash(fileInput.files[0]);
        }
      });

      const textArea = tbEl('textarea', {
        className: 'textarea mono',
        style: { minHeight: '72px' },
        placeholder: '输入文本（按 UTF-8 实时计算 MD5 / SHA-1 / SHA-256 / SHA-512）'
      });

      let textTimer = null;
      const runTextHash = () => {
        const val = textArea.value;
        if (val === '') {
          for (const k of ['md5', 'sha1', 'sha256', 'sha512']) {
            textValues[k] = '';
            textCodeEls[k].textContent = '—';
          }
          updateVerifyMatch();
          return;
        }
        textValues.md5 = tbMd5Text(val);
        textCodeEls.md5.textContent = textValues.md5;
        clearTimeout(textTimer);
        textTimer = setTimeout(async () => {
          const buf = new TextEncoder().encode(val);
          const [s1, s256, s512] = await Promise.all([
            tbDigestWebCrypto('SHA-1', buf),
            tbDigestWebCrypto('SHA-256', buf),
            tbDigestWebCrypto('SHA-512', buf)
          ]);
          textValues.sha1 = s1.ok ? s1.hex : '';
          textCodeEls.sha1.textContent = s1.ok ? s1.hex : s1.error;
          textValues.sha256 = s256.ok ? s256.hex : '';
          textCodeEls.sha256.textContent = s256.ok ? s256.hex : s256.error;
          textValues.sha512 = s512.ok ? s512.hex : '';
          textCodeEls.sha512.textContent = s512.ok ? s512.hex : s512.error;
          updateVerifyMatch();
        }, 50);
      };
      textArea.addEventListener('input', runTextHash);

      const element = tbEl('div', { className: 'tool-panel' }, [
        tbEl('h2', { textContent: '文件与文本哈希（MD5 / SHA）' }),
        tbEl('p', { className: 'desc', textContent: '本地分块流式计算文件 MD5 与 SHA-1 / SHA-256 / SHA-512，支持粘贴预期校验值自动核对。' }),
        dropEl,
        fileInput,
        progressWrap,
        statusEl,
        resultHost,
        tbEl('h3', { textContent: '文本哈希' }),
        textArea,
        makeHashRow('MD5', 'md5', textValues, textCodeEls),
        makeHashRow('SHA-1', 'sha1', textValues, textCodeEls),
        makeHashRow('SHA-256', 'sha256', textValues, textCodeEls),
        makeHashRow('SHA-512', 'sha512', textValues, textCodeEls),
        tbEl('h3', { textContent: '一致性核对' }),
        expectedEl,
        verifyBadgeEl
      ]);

      return {
        element,
        receiveText(text) {
          textArea.value = text;
          runTextHash();
        }
      };
    }
  },
  {
    id: 'qr',
    category: 'crypto',
    name: '二维码生成',
    enName: 'QR Code Generator',
    aliases: ['qr', 'qrcode', 'png', '二维码'],
    summary: '离线实时生成高清二维码并下载 PNG，支持纠错等级与像素下限保护',
    icon: 'qr',
    mount() {
      const textEl = tbEl('textarea', {
        className: 'textarea',
        placeholder: '输入网址、文字等，输入即生成'
      });
      const eclEl = tbEl('select', { className: 'select' }, [
        tbEl('option', { value: 'L', textContent: 'L（约 7%，容量最大）' }),
        tbEl('option', { value: 'M', selected: true, textContent: 'M（约 15%，默认）' }),
        tbEl('option', { value: 'Q', textContent: 'Q（约 25%）' }),
        tbEl('option', { value: 'H', textContent: 'H（约 30%，最耐损）' })
      ]);
      const minPxEl = tbEl('select', { className: 'select' }, [
        tbEl('option', { value: '2', textContent: '2px（宽松）' }),
        tbEl('option', { value: '3', selected: true, textContent: '3px（推荐）' }),
        tbEl('option', { value: '4', textContent: '4px（稳妥）' })
      ]);
      const dlBtn = tbEl('button', {
        type: 'button',
        className: 'btn primary',
        disabled: true,
        onClick: () => tbDownloadDataUrl(canvasEl.toDataURL('image/png'), 'qrcode.png')
      }, [tbIcon('download'), tbEl('span', { textContent: '下载 PNG' })]);
      const statsEl = tbEl('div', { className: 'meta', textContent: '已输入 0 字符 · 0 字节（UTF-8）' });
      const statusEl = tbEl('div', { className: 'status' });
      const emptyEl = tbEl('div', { className: 'qr-empty', textContent: '输入内容后，这里会显示二维码' });
      const canvasEl = tbEl('canvas', { className: 'qr-canvas', 'aria-label': '生成的二维码' });
      const metaEl = tbEl('p', { className: 'meta', style: { display: 'none' } });
      const panelRef = tbEl('div', { className: 'tool-panel' });

      const updateQr = () => {
        const text = textEl.value;
        const ecl = eclEl.value;
        const minPx = parseInt(minPxEl.value, 10);
        const bytes = new TextEncoder().encode(text).length;
        statsEl.textContent = `已输入 ${[...text].length} 字符 · ${bytes} 字节（UTF-8）`;

        if (text === '') {
          canvasEl.style.display = 'none';
          emptyEl.style.display = 'block';
          metaEl.style.display = 'none';
          dlBtn.disabled = true;
          statusEl.className = 'status';
          statusEl.textContent = '';
          return;
        }

        const availW = (panelRef.clientWidth || 520) - 48;
        const availH = window.innerHeight - 160;
        const displaySize = Math.max(Math.min(availW, availH, 380), 180);

        let qr = null;
        try {
          qr = createQrMatrix(text, detectQrMode(text), ecl);
        } catch {
          qr = null;
        }

        if (!qr) {
          canvasEl.style.display = 'none';
          emptyEl.style.display = 'none';
          metaEl.style.display = 'none';
          dlBtn.disabled = true;
          statusEl.className = 'status show err';
          statusEl.textContent = `内容超出二维码最大容量（V40、纠错 ${ecl}），请缩短内容或将纠错等级调为 L。`;
          return;
        }

        const total = qr.moduleCount + 8;
        const perModule = displaySize / total;
        if (perModule < minPx) {
          canvasEl.style.display = 'none';
          emptyEl.style.display = 'none';
          metaEl.style.display = 'none';
          dlBtn.disabled = true;
          statusEl.className = 'status show err';
          statusEl.textContent = `这段内容需要 V${qr.version}（${qr.moduleCount}×${qr.moduleCount} 模块），按当前显示尺寸每模块仅约 ${perModule.toFixed(1)}px，低于所选 ${minPx}px 下限，可把最小像素改为 2px 或降低纠错等级。`;
          return;
        }

        statusEl.className = 'status';
        statusEl.textContent = '';
        emptyEl.style.display = 'none';

        const scale = displaySize > 1200 ? 1 : 2;
        const cell = Math.max(1, Math.floor((displaySize * scale) / total));
        const pxSize = cell * total;
        canvasEl.width = pxSize;
        canvasEl.height = pxSize;
        canvasEl.style.width = `${pxSize / scale}px`;
        canvasEl.style.height = 'auto';

        const ctx2d = canvasEl.getContext('2d');
        ctx2d.fillStyle = '#ffffff';
        ctx2d.fillRect(0, 0, pxSize, pxSize);
        ctx2d.fillStyle = '#000000';
        for (let r = 0; r < qr.moduleCount; r += 1) {
          for (let c = 0; c < qr.moduleCount; c += 1) {
            if (qr.isDark(r, c)) {
              ctx2d.fillRect((c + 4) * cell, (r + 4) * cell, cell, cell);
            }
          }
        }
        canvasEl.style.display = 'inline-block';
        dlBtn.disabled = false;
        metaEl.style.display = 'block';
        metaEl.textContent = `版本 V${qr.version} · ${qr.moduleCount} × ${qr.moduleCount} 模块 · 显示 ${Math.round(pxSize / scale)}px · 每模块约 ${(pxSize / scale / total).toFixed(1)}px · 纠错 ${ecl}`;
      };

      textEl.addEventListener('input', updateQr);
      eclEl.addEventListener('change', updateQr);
      minPxEl.addEventListener('change', updateQr);

      panelRef.appendChild(tbEl('h2', { textContent: '二维码生成器' }));
      panelRef.appendChild(tbEl('p', { className: 'desc', textContent: '输入内容实时生成二维码，本地 Canvas 绘制，可下载高清 PNG。' }));
      panelRef.appendChild(tbEl('label', { className: 'flabel', textContent: '内容' }));
      panelRef.appendChild(textEl);
      panelRef.appendChild(tbEl('div', { className: 'opts' }, [
        tbEl('label', {}, [tbEl('span', { textContent: '纠错等级' }), eclEl]),
        tbEl('label', {}, [tbEl('span', { textContent: '每模块最小像素' }), minPxEl])
      ]));
      panelRef.appendChild(tbEl('div', { className: 'btnrow' }, [
        tbEl('button', {
          type: 'button',
          className: 'btn',
          textContent: '清空',
          onClick: () => {
            textEl.value = '';
            updateQr();
            textEl.focus();
          }
        }),
        dlBtn
      ]));
      panelRef.appendChild(statsEl);
      panelRef.appendChild(statusEl);
      panelRef.appendChild(tbEl('div', { className: 'qrbox', style: { marginTop: '12px' } }, [emptyEl, canvasEl, metaEl]));

      return {
        element: panelRef,
        receiveText(text) {
          textEl.value = text;
          updateQr();
        }
      };
    }
  },
  {
    id: 'uuid',
    category: 'crypto',
    name: 'UUID / 随机 ID',
    enName: 'UUID & Random ID',
    aliases: ['uuid', 'guid', 'nanoid', 'hex', 'random', '随机'],
    summary: '基于 CSPRNG 批量生成 UUID v4、有序 UUID v7、NanoID 与随机 Hex/Base64',
    icon: 'sparkles',
    mount(ctx) {
      const kindEl = tbEl('select', { className: 'select' }, [
        tbEl('option', { value: 'v4', textContent: 'UUID v4（随机）' }),
        tbEl('option', { value: 'v7', textContent: 'UUID v7（时间有序 RFC 9562）' }),
        tbEl('option', { value: 'nanoid', textContent: 'NanoID（默认 21 字符）' }),
        tbEl('option', { value: 'hex', textContent: '随机 Hex（16 字节 / 32 位）' }),
        tbEl('option', { value: 'b64', textContent: '随机 Base64URL（24 字节）' })
      ]);
      const countEl = tbEl('select', { className: 'select' }, [1, 5, 10, 20, 50].map((n) => tbEl('option', {
        value: String(n),
        selected: n === 5,
        textContent: `生成 ${n} 个`
      })));
      const upperEl = tbEl('input', { type: 'checkbox', checked: false });
      const listHost = tbEl('div', { className: 'id-list' });
      let currentIds = [];

      const generateBatch = () => {
        const kind = kindEl.value;
        const count = parseInt(countEl.value, 10) || 5;
        const upper = upperEl.checked;
        currentIds = [];
        for (let i = 0; i < count; i += 1) {
          let val;
          if (kind === 'v4') val = tbGenerateUuidV4();
          else if (kind === 'v7') val = tbGenerateUuidV7();
          else if (kind === 'nanoid') val = tbGenerateNanoId(21);
          else if (kind === 'hex') val = tbGenerateRandomHex(16);
          else val = tbGenerateRandomBase64(24, true);
          if (upper && (kind === 'v4' || kind === 'v7' || kind === 'hex')) {
            val = val.toUpperCase();
          }
          currentIds.push(val);
        }

        tbClear(listHost);
        const frag = document.createDocumentFragment();
        for (let i = 0; i < currentIds.length; i += 1) {
          const val = currentIds[i];
          frag.appendChild(tbEl('div', { className: 'id-item' }, [
            tbEl('code', { className: 'mono', textContent: val }),
            tbEl('button', {
              type: 'button',
              className: 'btn btn-xs',
              textContent: '复制',
              onClick: () => { void tbCopyText(val, ctx); }
            })
          ]));
        }
        listHost.appendChild(frag);
      };

      kindEl.addEventListener('change', generateBatch);
      countEl.addEventListener('change', generateBatch);
      upperEl.addEventListener('change', generateBatch);
      generateBatch();

      const element = tbEl('div', { className: 'tool-panel' }, [
        tbEl('h2', { textContent: 'UUID / 随机 ID 生成器' }),
        tbEl('p', { className: 'desc', textContent: '使用浏览器安全随机数（crypto.getRandomValues）无偏生成标识符。' }),
        tbEl('div', { className: 'opts' }, [
          tbEl('label', {}, [tbEl('span', { textContent: '类型' }), kindEl]),
          tbEl('label', {}, [tbEl('span', { textContent: '数量' }), countEl]),
          tbEl('label', {}, [upperEl, tbEl('span', { textContent: '大写（UUID/Hex）' })])
        ]),
        tbEl('div', { className: 'btnrow' }, [
          tbEl('button', { type: 'button', className: 'btn primary', textContent: '重新生成', onClick: generateBatch }),
          tbEl('button', {
            type: 'button',
            className: 'btn',
            onClick: () => { void tbCopyText(currentIds.join('\n'), ctx); }
          }, [tbIcon('copy'), tbEl('span', { textContent: '复制全部' })])
        ]),
        listHost
      ]);

      return { element };
    }
  }
];
