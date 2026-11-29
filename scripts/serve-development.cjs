// Dedicated localhost origin; never serves or migrates production storage.
const http = require('http'), fs = require('fs'), path = require('path');
const assets = path.resolve(__dirname,'../app/src/main/assets'), tools = path.resolve(__dirname,'../tools');
const modules = ['storage-spike','storage-session','consultation-commands','consultation-ui','store-commands'];
function createServer() {
  return http.createServer((req,res) => {
    const url = new URL(req.url,'http://localhost').pathname;let file, body;
    if (url === '/' || url === '/index.html') file = path.join(tools,'development-app.html');
    else if (url.startsWith('/dev/')) {
      const name = url.slice(5);
      if (![...modules.map(name => name+'.js'),'development-app.js'].includes(name)) return res.writeHead(404).end();
      file = path.join(tools,name);
    } else if (url.startsWith('/model/')) {
      file = path.resolve(assets,'.' + url.slice(6).replace(/\/$/,'/index.html'));
      if (!file.startsWith(assets + path.sep)) return res.writeHead(403).end();
      if (file.endsWith(path.sep+'updates.js')) body = '// Development model does not register a service worker.';
      if (file.endsWith(path.sep+'storage.js')) body = `const blockedRecordStores = new Set();function writeRecordStore(){throw Error('Model is read-only');}window.addEventListener('DOMContentLoaded',()=>{applyClinicConfigToUI();renderCart();updateFollowupDefault();});`;
      if (file.endsWith(path.sep+'drafts.js')) body = fs.readFileSync(file,'utf8').split("window.addEventListener('DOMContentLoaded'")[0];
      if (file.endsWith(path.sep+'index.html')) body = fs.readFileSync(file,'utf8').replace('</body>',modules.map(name => '<script src="/dev/'+name+'.js"></script>').join('')+'<script>window.DevModel={template:()=>captureDraftContent(),clinic:()=>structuredClone(clinicConfig),id:newPatientId,validDraft,clinicFields:CLINIC_FIELDS,languages:Object.fromEntries(Object.entries(TRANSLATIONS).map(([key,value])=>[key,value.name]))};</script></body>');
    } else return res.writeHead(404).end();
    try {
      res.setHeader('Cache-Control','no-store');
      res.setHeader('Content-Type',({'.html':'text/html; charset=utf-8','.js':'application/javascript','.css':'text/css','.json':'application/json','.woff2':'font/woff2'})[path.extname(file)] || 'application/octet-stream');
      res.end(body ?? fs.readFileSync(file));
    } catch {res.writeHead(404).end();}
  });
}
module.exports = {createServer};
if (require.main === module) {
  const server = createServer().listen(Number(process.env.AROGYA_DEV_PORT || 8095),'127.0.0.1',() => console.log('Development app: http://127.0.0.1:'+server.address().port+' — separate test storage; fictional records only.'));
}
