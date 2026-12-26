const fs=require('node:fs')
fs.mkdirSync('dist',{recursive:true})
for(const asset of ['index.html','style.css','social.css','social.js','admin.js','practice.js','keys.js','keyboard.js','passages.js','results.js']) fs.copyFileSync(asset,'dist/'+asset)
