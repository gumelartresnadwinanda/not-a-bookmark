import { defineConfig } from 'wxt';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  vite: () => ({
    plugins: [tailwindcss()],
  }),
  manifest: ({ browser }) => {
    const permissions = [
      'storage',
      'tabs',
      'activeTab',
      'scripting',
      'alarms',
      'bookmarks',
      'contextMenus',
    ];

    if (browser === 'chrome' || browser === 'edge' || browser === 'opera') {
      permissions.push('sidePanel');
    }

    return {
      name: 'Not a Bookmark',
      description:
        'Private link vault, command palette, and visual manager isolated from native browser bookmarks and address bar suggestions.',
      permissions,
      host_permissions: ['<all_urls>'],
      icons: {
        16: 'icon/icon-16.png',
        32: 'icon/icon-32.png',
        48: 'icon/icon-48.png',
        128: 'icon/icon-128.png',
      },
      action: {
        default_title: 'Save to Not a Bookmark',
        default_icon: {
          16: 'icon/icon-16.png',
          32: 'icon/icon-32.png',
          48: 'icon/icon-48.png',
          128: 'icon/icon-128.png',
        },
      },
      commands: {
        'open-command-palette': {
          suggested_key: {
            default: 'Alt+K',
            mac: 'Alt+K',
          },
          description: 'Open Not a Bookmark Command Palette',
        },
        'quick-save-page': {
          suggested_key: {
            default: 'Alt+S',
            mac: 'Alt+S',
          },
          description: 'Save current page to Not a Bookmark',
        },
        'open-side-panel': {
          suggested_key: {
            default: 'Alt+Shift+B',
            mac: 'Alt+Shift+B',
          },
          description: 'Open Not a Bookmark Side Panel',
        },
      },
      ...(browser === 'firefox'
        ? {
            browser_specific_settings: {
              gecko: {
                id: 'not-a-bookmark@local.extension',
                strict_min_version: '121.0',
                data_collection_permissions: {
                  required: ['none'],
                },
              },
            },
          }
        : {}),
    };
  },
});
