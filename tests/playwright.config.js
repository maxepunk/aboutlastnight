// @ts-check
const { defineConfig, devices } = require('@playwright/test');

/**
 * Playwright configuration for About Last Night test suite
 * Supports four modes: quick (pre-commit), comprehensive (pre-deployment),
 * layout (page measurements that hold whatever the content is) and
 * acceptance (the record of the landing photo upgrade as approved on
 * 2026-11-29). Acceptance runs with layout mode's settings.
 */

// Determine test mode from environment variable
const testMode = process.env.TEST_MODE || 'quick';
const isQuickMode = testMode === 'quick';
const isLayoutMode = testMode === 'layout' || testMode === 'acceptance';
const isFastMode = isQuickMode || isLayoutMode;

const TEST_DIRS = { quick: './quick', comprehensive: './comprehensive', layout: './layout', acceptance: './acceptance' };
if (!TEST_DIRS[testMode]) throw new Error(`Unknown TEST_MODE: ${testMode}`);

module.exports = defineConfig({
  // Test directory based on mode
  testDir: TEST_DIRS[testMode],

  // Maximum time one test can run
  timeout: isLayoutMode ? 60000 : isQuickMode ? 15000 : 30000,

  // Test execution settings
  fullyParallel: true,
  forbidOnly: !!process.env.CI,

  // Retries: fail fast in pre-commit and layout, allow retries in comprehensive
  retries: isFastMode ? 0 : 2,

  // Number of parallel workers
  workers: isLayoutMode ? 4 : isQuickMode ? 3 : 2,

  // Reporter configuration
  reporter: [
    ['list'],
    ['html', { open: 'never', outputFolder: 'playwright-report' }]
  ],

  // Shared settings for all projects
  use: {
    // Base URL for testing
    baseURL: process.env.BASE_URL || 'http://localhost:8000',

    // Collect trace on failure for debugging
    trace: isFastMode ? 'off' : 'on-first-retry',

    // Screenshot on failure
    screenshot: 'only-on-failure',

    // Video recording
    video: isFastMode ? 'off' : 'retain-on-failure',

    // Action timeout
    actionTimeout: isFastMode ? 10000 : 15000,
  },

  // Browser projects
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        // Headless for quick and layout modes, visible for comprehensive (easier debugging)
        headless: isFastMode ? true : false,
      },
    },
  ],

  // Web server configuration (for local testing)
  // On Windows, `python -m http.server` refuses connections once 5 are
  // waiting (its listen queue), and parallel workers loading pages hit that,
  // so pages load without some of their CSS. The Windows command runs the
  // same server with a longer queue.
  webServer: process.env.USE_LOCAL_SERVER === 'true' ? {
    command: process.platform === 'win32'
      ? 'python -c "import runpy, socketserver, sys; socketserver.TCPServer.request_queue_size = 128; sys.argv[1:] = [\'8000\']; runpy.run_module(\'http.server\', run_name=\'__main__\')"'
      : 'python3 -m http.server 8000',
    port: 8000,
    timeout: 10000,
    reuseExistingServer: !process.env.CI,
    cwd: '..',  // Run from project root
    stderr: 'ignore',  // http.server logs every request there, which buries the test results
  } : undefined,
});
