const path = require('path');

/** Where the measured suites are checked out: three sibling folders. */
const PLAYWRIGHT_DIR = path.resolve(__dirname, '..', '..');
const SELENIUM_DIR = path.resolve(PLAYWRIGHT_DIR, '..', 'Selenium-masters-thesis-code');
/** Branch article-s3 of the Selenium repo: S2 with a shared wait helper. */
const S3_DIR = `${SELENIUM_DIR}-s3`;

module.exports = { PLAYWRIGHT_DIR, SELENIUM_DIR, S3_DIR };
