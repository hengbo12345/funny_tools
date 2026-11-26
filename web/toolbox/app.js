import { tbEl, tbClear, tbIcon } from './lib/dom.js';
import { TB_ENCODE_TOOLS } from './tools/encode_tools.js';
import { TB_TEXT_TOOLS } from './tools/text_tools.js';
import { TB_CRYPTO_TOOLS } from './tools/crypto_tools.js';
import { TB_CONVERT_TOOLS } from './tools/convert_tools.js';

const TB_CATEGORIES = [
  { id: 'encode', label: '编解码与格式' },
  { id: 'text', label: '文本与测试' },
  { id: 'crypto', label: '哈希与生成' },
  { id: 'convert', label: '转换与计算' }
];

const ALL_TOOLS = [
  ...TB_ENCODE_TOOLS,
  ...TB_TEXT_TOOLS,
  ...TB_CRYPTO_TOOLS,
  ...TB_CONVERT_TOOLS
];

function detectTheme() {
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return 'light';
}

export function bootstrapToolbox() {
  const root = document.getElementById('app');
  if (!root) return;

  const toolMap = new Map(ALL_TOOLS.map((item) => [item.id, item]));
  const mountedTools = new Map();

  let activeToolId = ALL_TOOLS[0].id;
  let theme = detectTheme();
  let paletteOpen = false;
  let paletteQuery = '';
  let paletteIndex = 0;
  let toastTimer = null;

  document.documentElement.setAttribute('data-theme', theme);

  const toastEl = tbEl('div', { className: 'toast', role: 'status' });
  const panelHost = tbEl('main', { className: 'panel-host' });
  const navEl = tbEl('nav', { className: 'tabs', role: 'tablist', 'aria-label': '工具列表' });
  const paletteHost = tbEl('div');

  const ctx = {
    toast(msg) {
      toastEl.textContent = msg;
      toastEl.classList.add('show');
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => {
        toastEl.classList.remove('show');
      }, 1800);
    },
    sendToTool(targetId, text) {
      const target = toolMap.get(targetId);
      if (!target) return;
      activateTool(targetId);
      const instance = mountedTools.get(targetId);
      if (instance && typeof instance.receiveText === 'function') {
        instance.receiveText(text);
      }
      ctx.toast(`已发送到「${target.name}」`);
    }
  };

  function ensureMounted(toolId) {
    if (mountedTools.has(toolId)) {
      return mountedTools.get(toolId);
    }
    const desc = toolMap.get(toolId);
    if (!desc) return null;
    const instance = desc.mount(ctx);
    mountedTools.set(toolId, instance);
    panelHost.appendChild(instance.element);
    return instance;
  }

  function renderNav() {
    tbClear(navEl);
    for (let c = 0; c < TB_CATEGORIES.length; c += 1) {
      const cat = TB_CATEGORIES[c];
      const toolsInCat = ALL_TOOLS.filter((item) => item.category === cat.id);
      if (toolsInCat.length === 0) continue;
      navEl.appendChild(tbEl('div', { className: 'nav-cat', textContent: cat.label }));
      for (let i = 0; i < toolsInCat.length; i += 1) {
        const tool = toolsInCat[i];
        navEl.appendChild(tbEl('button', {
          type: 'button',
          className: 'nav-item',
          role: 'tab',
          'aria-selected': tool.id === activeToolId ? 'true' : 'false',
          onClick: () => activateTool(tool.id)
        }, [
          tbIcon(tool.icon),
          tbEl('span', { textContent: tool.name })
        ]));
      }
    }
  }

  function activateTool(toolId) {
    if (!toolMap.has(toolId)) return;
    activeToolId = toolId;
    ensureMounted(toolId);
    for (const [id, inst] of mountedTools.entries()) {
      inst.element.style.display = id === toolId ? 'block' : 'none';
    }
    renderNav();
  }

  function filterPaletteTools(q) {
    const needle = (q || '').trim().toLowerCase();
    if (!needle) return ALL_TOOLS;
    return ALL_TOOLS.filter((tool) => {
      const hay = `${tool.name} ${tool.enName} ${tool.aliases.join(' ')} ${tool.summary}`.toLowerCase();
      return hay.includes(needle);
    });
  }

  function renderPalette() {
    tbClear(paletteHost);
    if (!paletteOpen) return;

    const listEl = tbEl('div', { className: 'palette-list' });
    const renderItems = () => {
      tbClear(listEl);
      const matched = filterPaletteTools(paletteQuery);
      if (paletteIndex >= matched.length) paletteIndex = Math.max(0, matched.length - 1);
      if (matched.length === 0) {
        listEl.appendChild(tbEl('div', { className: 'sidebar-empty', textContent: '没有匹配的工具' }));
        return;
      }
      for (let i = 0; i < matched.length; i += 1) {
        const tool = matched[i];
        listEl.appendChild(tbEl('button', {
          type: 'button',
          className: i === paletteIndex ? 'palette-item active' : 'palette-item',
          onClick: () => {
            paletteOpen = false;
            renderPalette();
            activateTool(tool.id);
          }
        }, [
          tbEl('div', { style: { display: 'flex', alignItems: 'center', gap: '10px' } }, [
            tbIcon(tool.icon),
            tbEl('div', {}, [
              tbEl('div', { className: 'palette-item-title', textContent: `${tool.name} · ${tool.enName}` }),
              tbEl('div', { className: 'palette-item-sub', textContent: tool.summary })
            ])
          ]),
          tbEl('span', { className: 'kbd', textContent: 'Enter' })
        ]));
      }
    };

    const searchInput = tbEl('input', {
      type: 'text',
      className: 'palette-input',
      value: paletteQuery,
      placeholder: '搜索工具名称或关键词（例如：jwt、diff、hash、时间戳、二维码）...',
      onInput: (e) => {
        paletteQuery = e.target.value;
        paletteIndex = 0;
        renderItems();
      },
      onKeydown: (e) => {
        const matched = filterPaletteTools(paletteQuery);
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          if (matched.length > 0) {
            paletteIndex = (paletteIndex + 1) % matched.length;
            renderItems();
          }
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          if (matched.length > 0) {
            paletteIndex = (paletteIndex - 1 + matched.length) % matched.length;
            renderItems();
          }
        } else if (e.key === 'Enter') {
          e.preventDefault();
          if (matched[paletteIndex]) {
            const id = matched[paletteIndex].id;
            paletteOpen = false;
            renderPalette();
            activateTool(id);
          }
        } else if (e.key === 'Escape') {
          paletteOpen = false;
          renderPalette();
        }
      }
    });

    renderItems();
    paletteHost.appendChild(tbEl('div', {
      className: 'palette-backdrop',
      onClick: (e) => {
        if (e.target === e.currentTarget) {
          paletteOpen = false;
          renderPalette();
        }
      }
    }, [
      tbEl('div', { className: 'palette-card', role: 'dialog', 'aria-modal': 'true' }, [
        searchInput,
        listEl
      ])
    ]));

    setTimeout(() => searchInput.focus(), 0);
  }

  const themeBtn = tbEl('button', {
    type: 'button',
    className: 'btn',
    onClick: () => {
      theme = theme === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', theme);
      tbClear(themeBtn);
      themeBtn.appendChild(tbIcon(theme === 'dark' ? 'sun' : 'moon'));
      themeBtn.appendChild(tbEl('span', { textContent: theme === 'dark' ? '浅色' : '深色' }));
    }
  }, [
    tbIcon(theme === 'dark' ? 'sun' : 'moon'),
    tbEl('span', { textContent: theme === 'dark' ? '浅色' : '深色' })
  ]);

  const shell = tbEl('div', { className: 'wrap' }, [
    tbEl('header', { className: 'top-bar' }, [
      tbEl('div', { className: 'brand' }, [
        tbEl('span', { className: 'brand-badge' }, tbIcon('wrench')),
        tbEl('div', {}, [
          tbEl('h1', { textContent: '离线开发工具箱' }),
          tbEl('p', { textContent: '13 合 1 本地瑞士军刀 · 严格 CSP 零外联 · 零持久化缓存' })
        ])
      ]),
      tbEl('div', { className: 'top-actions' }, [
        tbEl('button', {
          type: 'button',
          className: 'cmd-trigger',
          onClick: () => {
            paletteOpen = true;
            paletteQuery = '';
            paletteIndex = 0;
            renderPalette();
          }
        }, [
          tbEl('span', { style: { display: 'inline-flex', alignItems: 'center', gap: '6px' } }, [
            tbIcon('search'),
            tbEl('span', { textContent: '快速切换工具...' })
          ]),
          tbEl('span', { className: 'kbd', textContent: 'Ctrl+K' })
        ]),
        themeBtn
      ])
    ]),
    tbEl('div', { className: 'layout' }, [
      tbEl('aside', { className: 'sidebar' }, [
        navEl,
        tbEl('a', {
          className: 'vault-card',
          href: './passportvault.html',
          target: '_blank',
          rel: 'noopener noreferrer'
        }, [
          tbEl('div', { className: 'vault-card-head' }, [
            tbEl('span', { style: { display: 'inline-flex', alignItems: 'center', gap: '6px' } }, [
              tbIcon('shield'),
              tbEl('span', { textContent: '打开密码金库 (独立隔离)' })
            ]),
            tbIcon('external')
          ]),
          tbEl('div', {
            className: 'vault-card-desc',
            textContent: 'Passport Vault 在独立标签页与内存进程中运行，与日常工具隔离以防跨面板泄密。'
          })
        ])
      ]),
      panelHost
    ]),
    tbEl('p', {
      className: 'foot',
      textContent: `所有工具均由内置脚本在本地浏览器执行，绝不联网或写入浏览器缓存 · 二维码模块基于 qrcode-generator 1.4.3 (MIT) · 构建 ${window.__TOOLBOX_VERSION__ || 'dev'}`
    }),
    paletteHost,
    toastEl
  ]);

  root.appendChild(shell);
  activateTool(activeToolId);

  window.addEventListener('keydown', (e) => {
    const isMod = e.ctrlKey || e.metaKey;
    if (isMod && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      paletteOpen = !paletteOpen;
      paletteQuery = '';
      paletteIndex = 0;
      renderPalette();
      return;
    }
    const tag = document.activeElement ? document.activeElement.tagName : '';
    const isTyping = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
    if (!paletteOpen && !isTyping && e.key === '/') {
      e.preventDefault();
      paletteOpen = true;
      paletteQuery = '';
      paletteIndex = 0;
      renderPalette();
      return;
    }
    if (paletteOpen && e.key === 'Escape') {
      paletteOpen = false;
      renderPalette();
    }
  });
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => bootstrapToolbox(), { once: true });
  } else {
    bootstrapToolbox();
  }
}
