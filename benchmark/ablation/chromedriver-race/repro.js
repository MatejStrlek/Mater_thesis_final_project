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
const http=require('http');const {Builder,By,until}=require('selenium-webdriver');const chrome=require('selenium-webdriver/chrome');
const [,,bin,drv,secs]=process.argv;const big='.a{color:red}'.repeat(20000),js='for(let i=0,s=0;i<2e6;i++)s+=i;';
const srv=http.createServer((q,r)=>{if(q.method==='POST')return setTimeout(()=>{r.writeHead(302,{location:q.url});r.end()},10);
if(q.url==='/s.css'){r.setHeader('content-type','text/css');return r.end(big)}if(q.url==='/s.js')return r.end(js);
setTimeout(()=>{r.setHeader('content-type','text/html');const c=q.url==='/confirm'?' onsubmit="return confirm(1)"':'';r.write('<link rel=stylesheet href=/s.css><form method=post action="'+q.url+'"'+c+'><table>'+'<tr class=r><td><b>x</b></td></tr>'.repeat(300)+'</table><button id=b>go</button></form>');setTimeout(()=>r.end('<script src=/s.js></script>'),5)},10)}).listen(0,async()=>{
const base='http://localhost:'+srv.address().port;
await Promise.all(['/plain','/confirm','/confirm'].map(async(path,i)=>{
const o=new chrome.Options();o.setChromeBinaryPath(bin);o.addArguments('--headless=new','--no-sandbox','--disable-dev-shm-usage');
const d=await new Builder().forBrowser('chrome').setChromeOptions(o).setChromeService(new chrome.ServiceBuilder(drv)).build();
const c={};let n=0;const end=Date.now()+secs*1000;
try{while(Date.now()<end){try{await d.get(base+path);const row=await d.findElement(By.css('.r'));await d.executeScript('arguments[0].click()',await d.findElement(By.id('b')));if(path==='/confirm')await (await d.wait(until.alertIsPresent(),5000)).accept();n++;
for(;;){try{await row.getTagName()}catch(e){const k='getTagName -> '+e.name+': '+e.message.split('\n')[0].slice(0,120);c[k]=(c[k]||0)+1;break}}}catch(e){const k='other step -> '+e.name+': '+e.message.split('\n')[0].slice(0,120);c[k]=(c[k]||0)+1}}}
finally{console.log(path,i,'reloads',n,JSON.stringify(c,null,1));await d.quit()}}));srv.close()});
