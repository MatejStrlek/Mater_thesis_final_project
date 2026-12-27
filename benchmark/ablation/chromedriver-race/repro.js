/**
 * Reproduces the error behind every Selenium test failure of batch C, without
 * any suite code. The page submits a form, is redirected and replaced; meanwhile the
 * script asks for the tag name of an element of the old page, as until.stalenessOf
 * does, until that fails. Expected: always "stale element reference". ChromeDriver
 * sometimes answers "unknown error: ... Node with given id does not belong to the
 * document", which until.stalenessOf rethrows.
 *
 * Run through run.sh: node repro.js <chromium> <chromedriver> <seconds>
 */
const http = require('http');
const { Builder, By, until } = require('selenium-webdriver');
const chrome = require('selenium-webdriver/chrome');

const [chromium, chromedriver, seconds] = process.argv.slice(2);
const CSS = '.a{color:red}'.repeat(20000);
const SCRIPT = 'for (let i = 0, s = 0; i < 2e6; i++) s += i;';
const ROWS = '<tr class=r><td><b>x</b></td></tr>'.repeat(300);

const server = http.createServer((request, response) => {
  if (request.method === 'POST') {
    setTimeout(() => response.writeHead(302, { location: request.url }).end(), 10);
  } else if (request.url === '/s.css') {
    response.setHeader('content-type', 'text/css');
    response.end(CSS);
  } else if (request.url === '/s.js') {
    response.end(SCRIPT);
  } else {
    const confirm = request.url === '/confirm' ? ' onsubmit="return confirm(1)"' : '';
    setTimeout(() => {
      response.setHeader('content-type', 'text/html');
      response.write(`<link rel=stylesheet href=/s.css><form method=post action="${request.url}"${confirm}><table>${ROWS}</table><button id=b>go</button></form>`);
      setTimeout(() => response.end('<script src=/s.js></script>'), 5);
    }, 10);
  }
});

/** Replaces the page once and returns the error that ended the wait. */
async function replacePage(driver, url) {
  await driver.get(url);
  const row = await driver.findElement(By.css('.r'));
  await driver.executeScript('arguments[0].click()', await driver.findElement(By.id('b')));
  if (url.endsWith('/confirm')) await (await driver.wait(until.alertIsPresent(), 5000)).accept();
  for (;;) {
    try {
      await row.getTagName();
    } catch (error) {
      return `getTagName -> ${error.name}: ${error.message.split('\n')[0]}`;
    }
  }
}

async function run(path, base) {
  const options = new chrome.Options();
  options.setChromeBinaryPath(chromium);
  options.addArguments('--headless=new', '--no-sandbox', '--disable-dev-shm-usage');
  const driver = await new Builder()
    .forBrowser('chrome')
    .setChromeOptions(options)
    .setChromeService(new chrome.ServiceBuilder(chromedriver))
    .build();
  const answers = {};
  let reloads = 0;
  const end = Date.now() + seconds * 1000;
  try {
    while (Date.now() < end) {
      const answer = await replacePage(driver, base + path).catch((error) => `other step -> ${error.name}: ${error.message.split('\n')[0]}`);
      answers[answer] = (answers[answer] ?? 0) + 1;
      reloads++;
    }
  } finally {
    await driver.quit();
  }
  console.log(path, 'reloads', reloads, JSON.stringify(answers, null, 1));
}

server.listen(0, async () => {
  const base = `http://localhost:${server.address().port}`;
  await Promise.all(['/plain', '/confirm', '/confirm'].map((path) => run(path, base)));
  server.close();
});
