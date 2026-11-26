import {
  tbUrlEncode,
  tbUrlDecode,
  tbBase64Encode,
  tbBase64Decode,
  tbBase52Encode,
  tbBase52Decode,
  tbJsonProcess,
  tbDecodeJwt
} from '../lib/algorithms.js';
import {
  tbEl,
  tbClear,
  tbIcon,
  tbCopyText,
  tbBuildSendToBar
} from '../lib/dom.js';

function createStatusBox() {
  return tbEl('div', { className: 'status' });
}

function setStatusBox(el, kind, msg) {
  el.className = kind ? `status show ${kind}` : 'status';
  el.textContent = msg || '';
}

export const TB_ENCODE_TOOLS = [
  {
    id: 'url',
    category: 'encode',
    name: 'URL 编解码',
    enName: 'URL Encode / Decode',
    aliases: ['url', 'uri', 'encodeURIComponent', 'percent', '百分号'],
    summary: '对 URL 中的中文、空格和特殊字符做百分号编码或还原',
    icon: 'link',
    mount(ctx) {
      const inputEl = tbEl('textarea', {
        className: 'textarea mono',
        placeholder: '输入文本或编码后的 URL 字符串'
      });
      const outputEl = tbEl('textarea', {
        className: 'textarea mono',
        readOnly: true,
        placeholder: '结果会出现在这里'
      });
      const statusEl = createStatusBox();
      let mode = 'component';

      const encodeBtn = tbEl('button', {
        type: 'button',
        className: 'btn primary',
        textContent: 'Encode 编码 →',
        onClick: () => {
          try {
            outputEl.value = tbUrlEncode(inputEl.value, mode);
            setStatusBox(statusEl, '', '');
          } catch (e) {
            setStatusBox(statusEl, 'err', `编码失败：${e.message}`);
          }
        }
      });

      const decodeBtn = tbEl('button', {
        type: 'button',
        className: 'btn primary',
        textContent: 'Decode 解码 →',
        onClick: () => {
          try {
            outputEl.value = tbUrlDecode(inputEl.value, mode);
            setStatusBox(statusEl, '', '');
          } catch (e) {
            setStatusBox(statusEl, 'err', `解码失败：不是合法的百分号编码（${e.message}）`);
          }
        }
      });

      const element = tbEl('div', { className: 'tool-panel' }, [
        tbEl('h2', { textContent: 'URL Encode / Decode' }),
        tbEl('p', { className: 'desc', textContent: '对 URL 中的中文、空格和特殊字符做百分号编码，或把编码后的字符串还原。' }),
        tbEl('label', { className: 'flabel', textContent: '输入' }),
        inputEl,
        tbEl('div', { className: 'opts' }, [
          tbEl('label', {}, [
            tbEl('input', {
              type: 'radio',
              name: 'tbUrlMode',
              checked: true,
              onChange: () => { mode = 'component'; }
            }),
            tbEl('span', { textContent: 'encodeURIComponent（编码全部特殊字符）' })
          ]),
          tbEl('label', {}, [
            tbEl('input', {
              type: 'radio',
              name: 'tbUrlMode',
              onChange: () => { mode = 'uri'; }
            }),
            tbEl('span', { textContent: 'encodeURI（保留 : / ? & = 等结构符）' })
          ])
        ]),
        tbEl('div', { className: 'btnrow' }, [
          encodeBtn,
          decodeBtn,
          tbEl('button', {
            type: 'button',
            className: 'btn',
            onClick: () => {
              const t = inputEl.value;
              inputEl.value = outputEl.value;
              outputEl.value = t;
            }
          }, [tbIcon('swap'), tbEl('span', { textContent: '交换' })]),
          tbEl('button', {
            type: 'button',
            className: 'btn',
            textContent: '清空',
            onClick: () => {
              inputEl.value = '';
              outputEl.value = '';
              setStatusBox(statusEl, '', '');
            }
          })
        ]),
        statusEl,
        tbEl('label', { className: 'flabel', textContent: '输出' }),
        outputEl,
        tbEl('div', { className: 'btnrow spread' }, [
          tbEl('button', {
            type: 'button',
            className: 'btn small',
            onClick: () => { void tbCopyText(outputEl.value, ctx); }
          }, [tbIcon('copy'), tbEl('span', { textContent: '复制输出' })]),
          tbBuildSendToBar(ctx, () => outputEl.value, ['base64', 'json', 'qr', 'hash', 'diff'])
        ])
      ]);

      return {
        element,
        receiveText(text) {
          inputEl.value = text;
          inputEl.focus();
        }
      };
    }
  },
  {
    id: 'base64',
    category: 'encode',
    name: 'Base64 编解码',
    enName: 'Base64 Encode / Decode',
    aliases: ['b64', 'base64url', 'utf8'],
    summary: 'UTF-8 安全分块 Base64 / Base64URL 编解码，不乱码不爆栈',
    icon: 'code',
    mount(ctx) {
      const inputEl = tbEl('textarea', {
        className: 'textarea mono',
        placeholder: '输入任意文本，或粘贴一段 Base64 / Base64URL 字符串'
      });
      const outputEl = tbEl('textarea', {
        className: 'textarea mono',
        readOnly: true,
        placeholder: '结果会出现在这里'
      });
      const statusEl = createStatusBox();
      let urlSafe = false;

      const element = tbEl('div', { className: 'tool-panel' }, [
        tbEl('h2', { textContent: 'Base64 Encode / Decode' }),
        tbEl('p', { className: 'desc', textContent: '文本按 UTF-8 编码后分块转换，支持标准 Base64 与 URL-Safe Base64URL。' }),
        tbEl('label', { className: 'flabel', textContent: '输入' }),
        inputEl,
        tbEl('div', { className: 'opts' }, [
          tbEl('label', {}, [
            tbEl('input', {
              type: 'checkbox',
              checked: false,
              onChange: (e) => { urlSafe = e.target.checked; }
            }),
            tbEl('span', { textContent: 'URL-Safe（使用 - / _ 并省略尾部 =）' })
          ])
        ]),
        tbEl('div', { className: 'btnrow' }, [
          tbEl('button', {
            type: 'button',
            className: 'btn primary',
            textContent: 'Encode 编码 →',
            onClick: () => {
              try {
                outputEl.value = tbBase64Encode(inputEl.value, urlSafe);
                setStatusBox(statusEl, '', '');
              } catch (e) {
                setStatusBox(statusEl, 'err', `编码失败：${e.message}`);
              }
            }
          }),
          tbEl('button', {
            type: 'button',
            className: 'btn primary',
            textContent: 'Decode 解码 →',
            onClick: () => {
              try {
                outputEl.value = tbBase64Decode(inputEl.value, urlSafe);
                setStatusBox(statusEl, '', '');
              } catch {
                setStatusBox(statusEl, 'err', '解码失败：不是合法的 Base64，或解码结果不是合法 UTF-8 文本。');
              }
            }
          }),
          tbEl('button', {
            type: 'button',
            className: 'btn',
            onClick: () => {
              const t = inputEl.value;
              inputEl.value = outputEl.value;
              outputEl.value = t;
            }
          }, [tbIcon('swap'), tbEl('span', { textContent: '交换' })]),
          tbEl('button', {
            type: 'button',
            className: 'btn',
            textContent: '清空',
            onClick: () => {
              inputEl.value = '';
              outputEl.value = '';
              setStatusBox(statusEl, '', '');
            }
          })
        ]),
        statusEl,
        tbEl('label', { className: 'flabel', textContent: '输出' }),
        outputEl,
        tbEl('div', { className: 'btnrow spread' }, [
          tbEl('button', {
            type: 'button',
            className: 'btn small',
            onClick: () => { void tbCopyText(outputEl.value, ctx); }
          }, [tbIcon('copy'), tbEl('span', { textContent: '复制输出' })]),
          tbBuildSendToBar(ctx, () => outputEl.value, ['json', 'jwt', 'url', 'qr', 'hash', 'diff'])
        ])
      ]);

      return {
        element,
        receiveText(text) {
          inputEl.value = text;
          inputEl.focus();
        }
      };
    }
  },
  {
    id: 'base52',
    category: 'encode',
    name: 'Base52 编解码',
    enName: 'Base52 Encode / Decode',
    aliases: ['b52', 'letters', '纯字母'],
    summary: '只含 a–z A–Z 纯字母的 52 进制编码（完全兼容原 webtools.html）',
    icon: 'code',
    mount(ctx) {
      const inputEl = tbEl('textarea', {
        className: 'textarea mono',
        placeholder: '输入任意文本，或粘贴一段 Base52 字符串（仅 a–z、A–Z）'
      });
      const outputEl = tbEl('textarea', {
        className: 'textarea mono',
        readOnly: true,
        placeholder: '结果会出现在这里'
      });
      const statusEl = createStatusBox();

      const element = tbEl('div', { className: 'tool-panel' }, [
        tbEl('h2', { textContent: 'Base52 Encode / Decode' }),
        tbEl('p', { className: 'desc', textContent: '用 52 个字母 a–z A–Z（按 BigInt 52 进制）表示 UTF-8 字节，结果不含数字和符号。' }),
        tbEl('label', { className: 'flabel', textContent: '输入' }),
        inputEl,
        tbEl('div', { className: 'btnrow' }, [
          tbEl('button', {
            type: 'button',
            className: 'btn primary',
            textContent: 'Encode 编码 →',
            onClick: () => {
              try {
                outputEl.value = tbBase52Encode(inputEl.value);
                setStatusBox(statusEl, '', '');
              } catch (e) {
                setStatusBox(statusEl, 'err', `编码失败：${e.message}`);
              }
            }
          }),
          tbEl('button', {
            type: 'button',
            className: 'btn primary',
            textContent: 'Decode 解码 →',
            onClick: () => {
              try {
                outputEl.value = tbBase52Decode(inputEl.value);
                setStatusBox(statusEl, '', '');
              } catch (e) {
                setStatusBox(statusEl, 'err', `解码失败：${e.message}`);
              }
            }
          }),
          tbEl('button', {
            type: 'button',
            className: 'btn',
            onClick: () => {
              const t = inputEl.value;
              inputEl.value = outputEl.value;
              outputEl.value = t;
            }
          }, [tbIcon('swap'), tbEl('span', { textContent: '交换' })]),
          tbEl('button', {
            type: 'button',
            className: 'btn',
            textContent: '清空',
            onClick: () => {
              inputEl.value = '';
              outputEl.value = '';
              setStatusBox(statusEl, '', '');
            }
          })
        ]),
        statusEl,
        tbEl('label', { className: 'flabel', textContent: '输出' }),
        outputEl,
        tbEl('div', { className: 'btnrow spread' }, [
          tbEl('button', {
            type: 'button',
            className: 'btn small',
            onClick: () => { void tbCopyText(outputEl.value, ctx); }
          }, [tbIcon('copy'), tbEl('span', { textContent: '复制输出' })]),
          tbBuildSendToBar(ctx, () => outputEl.value, ['base64', 'url', 'qr', 'hash'])
        ])
      ]);

      return {
        element,
        receiveText(text) {
          inputEl.value = text;
          inputEl.focus();
        }
      };
    }
  },
  {
    id: 'json',
    category: 'encode',
    name: 'JSON 格式化',
    enName: 'JSON Formatter & Validator',
    aliases: ['json', 'pretty', 'minify', '格式化', '校验'],
    summary: '格式化（2/4 空格）、压缩与语法校验，精确提示行列错误位置',
    icon: 'braces',
    mount(ctx) {
      const inputEl = tbEl('textarea', {
        className: 'textarea mono',
        style: { minHeight: '150px' },
        placeholder: '{"name":"工具","list":[1,2,3],"nested":{"ok":true}}'
      });
      const outputEl = tbEl('textarea', {
        className: 'textarea mono',
        readOnly: true,
        style: { minHeight: '150px' },
        placeholder: '格式化结果会出现在这里'
      });
      const statusEl = createStatusBox();

      const runJson = (mode, indent) => {
        const res = tbJsonProcess(inputEl.value, mode, indent);
        if (!res.ok) {
          outputEl.value = '';
          const loc = res.line ? `（约第 ${res.line} 行第 ${res.col} 列附近）` : '';
          setStatusBox(statusEl, 'err', `✗ JSON 不合法：${res.error}${loc}`);
          return;
        }
        outputEl.value = res.output;
        setStatusBox(statusEl, 'ok', `✓ ${res.summary}`);
      };

      const element = tbEl('div', { className: 'tool-panel' }, [
        tbEl('h2', { textContent: 'JSON Formatter' }),
        tbEl('p', { className: 'desc', textContent: '格式化（Pretty）或压缩（Minimal）JSON，并校验合法性；出错时给出行列位置提示。' }),
        tbEl('label', { className: 'flabel', textContent: '输入 JSON' }),
        inputEl,
        tbEl('div', { className: 'btnrow' }, [
          tbEl('button', { type: 'button', className: 'btn primary', textContent: 'Pretty · 缩进 2', onClick: () => runJson('pretty', 2) }),
          tbEl('button', { type: 'button', className: 'btn primary', textContent: 'Pretty · 缩进 4', onClick: () => runJson('pretty', 4) }),
          tbEl('button', { type: 'button', className: 'btn primary', textContent: 'Minimal · 压缩', onClick: () => runJson('min', 0) }),
          tbEl('button', { type: 'button', className: 'btn', textContent: '仅校验', onClick: () => runJson('validate', 0) }),
          tbEl('button', {
            type: 'button',
            className: 'btn',
            onClick: () => {
              const t = inputEl.value;
              inputEl.value = outputEl.value;
              outputEl.value = t;
            }
          }, [tbIcon('swap'), tbEl('span', { textContent: '交换' })]),
          tbEl('button', {
            type: 'button',
            className: 'btn',
            textContent: '清空',
            onClick: () => {
              inputEl.value = '';
              outputEl.value = '';
              setStatusBox(statusEl, '', '');
            }
          })
        ]),
        statusEl,
        tbEl('label', { className: 'flabel', textContent: '输出' }),
        outputEl,
        tbEl('div', { className: 'btnrow spread' }, [
          tbEl('button', {
            type: 'button',
            className: 'btn small',
            onClick: () => { void tbCopyText(outputEl.value, ctx); }
          }, [tbIcon('copy'), tbEl('span', { textContent: '复制输出' })]),
          tbBuildSendToBar(ctx, () => outputEl.value || inputEl.value, ['diff', 'base64', 'url', 'hash', 'qr'])
        ])
      ]);

      return {
        element,
        receiveText(text) {
          inputEl.value = text;
          runJson('pretty', 2);
          inputEl.focus();
        }
      };
    }
  },
  {
    id: 'jwt',
    category: 'encode',
    name: 'JWT 离线解析',
    enName: 'JWT Decoder',
    aliases: ['jwt', 'token', 'bearer', 'claims', '令牌'],
    summary: '纯本地解码 Header / Payload 与过期时间状态，绝不联网校验',
    icon: 'key',
    mount(ctx) {
      const inputEl = tbEl('textarea', {
        className: 'textarea mono',
        style: { minHeight: '86px' },
        placeholder: '粘贴 JWT（支持带或不带 Bearer 前缀）：eyJhbGciOi...'
      });
      const statusEl = createStatusBox();
      const resultHost = tbEl('div');
      let lastPayloadPretty = '';

      const renderJwt = () => {
        tbClear(resultHost);
        lastPayloadPretty = '';
        const raw = inputEl.value.trim();
        if (!raw) {
          setStatusBox(statusEl, '', '');
          return;
        }
        const res = tbDecodeJwt(raw);
        if (!res.ok) {
          setStatusBox(statusEl, 'err', `✗ ${res.error}`);
          return;
        }
        lastPayloadPretty = res.payloadPretty;

        const statusMeta = {
          valid: { cls: 'ok', label: '✓ 处于有效时间窗口（exp 未过期，签名未离线验证）' },
          expired: { cls: 'err', label: '✗ Token 已过期（exp 已早于当前时间）' },
          notYetValid: { cls: 'info', label: 'Token 尚未生效（nbf 晚于当前时间）' },
          noExp: { cls: 'info', label: 'Payload 未包含 exp 过期时间声明（仅解码，未验签）' }
        }[res.timeStatus];
        setStatusBox(statusEl, statusMeta.cls, statusMeta.label);

        resultHost.appendChild(tbEl('div', { className: 'grid2' }, [
          tbEl('div', { className: 'card-sub' }, [
            tbEl('div', { className: 'card-sub-head' }, [
              tbEl('strong', { textContent: 'Header' }),
              tbEl('button', {
                type: 'button',
                className: 'btn btn-xs',
                textContent: '复制',
                onClick: () => { void tbCopyText(res.headerPretty, ctx); }
              })
            ]),
            tbEl('pre', { className: 'out', textContent: res.headerPretty })
          ]),
          tbEl('div', { className: 'card-sub' }, [
            tbEl('div', { className: 'card-sub-head' }, [
              tbEl('strong', { textContent: 'Payload (Claims)' }),
              tbEl('div', { className: 'btnrow', style: { margin: '0' } }, [
                tbEl('button', {
                  type: 'button',
                  className: 'btn btn-xs',
                  textContent: '复制',
                  onClick: () => { void tbCopyText(res.payloadPretty, ctx); }
                }),
                tbEl('button', {
                  type: 'button',
                  className: 'btn btn-xs',
                  textContent: '发送到 JSON',
                  onClick: () => ctx.sendToTool('json', res.payloadPretty)
                })
              ])
            ]),
            tbEl('pre', { className: 'out', textContent: res.payloadPretty })
          ])
        ]));

        if (res.timeClaims.length > 0) {
          resultHost.appendChild(tbEl('div', { className: 'card-sub', style: { marginTop: '12px' } }, [
            tbEl('strong', { textContent: '时间声明解析' }),
            tbEl('div', { className: 'kv-grid', style: { marginTop: '8px' } }, res.timeClaims.map((tc) => tbEl('div', { className: 'kv-item' }, [
              tbEl('span', { className: 'kv-key', textContent: `${tc.claim} (${tc.unix})` }),
              tbEl('span', { className: 'kv-val mono', textContent: `${tc.local} · ${tc.iso}` })
            ])))
          ]));
        }

        resultHost.appendChild(tbEl('div', { className: 'meta', textContent: `Signature (Base64URL): ${res.signature}` }));
      };

      inputEl.addEventListener('input', renderJwt);

      const element = tbEl('div', { className: 'tool-panel' }, [
        tbEl('h2', { textContent: 'JWT 离线解析器' }),
        tbEl('p', { className: 'desc', textContent: '纯本地解码 JWT 的 Header、Payload 与时间声明（iat/nbf/exp），不向任何外部发送令牌。' }),
        tbEl('label', { className: 'flabel', textContent: 'JWT Token' }),
        inputEl,
        tbEl('div', { className: 'btnrow' }, [
          tbEl('button', { type: 'button', className: 'btn primary', textContent: '立即解析', onClick: renderJwt }),
          tbEl('button', {
            type: 'button',
            className: 'btn',
            textContent: '填入示例',
            onClick: () => {
              const header = tbBase64Encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }), true);
              const payload = tbBase64Encode(JSON.stringify({
                sub: '1234567890',
                name: '离线工具用户',
                iat: Math.floor(Date.now() / 1000) - 600,
                exp: Math.floor(Date.now() / 1000) + 3600
              }), true);
              inputEl.value = `${header}.${payload}.demo_signature_only`;
              renderJwt();
            }
          }),
          tbEl('button', {
            type: 'button',
            className: 'btn',
            textContent: '清空',
            onClick: () => {
              inputEl.value = '';
              renderJwt();
            }
          })
        ]),
        statusEl,
        resultHost,
        tbBuildSendToBar(ctx, () => lastPayloadPretty, ['json', 'diff', 'base64'])
      ]);

      return {
        element,
        receiveText(text) {
          inputEl.value = text;
          renderJwt();
        }
      };
    }
  }
];
