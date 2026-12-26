const https = require('https');
const d = new Date();
d.setDate(d.getDate() - 4);
const sd = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const ed = `${new Date().getFullYear()}-${String(new Date().getMonth()+1).padStart(2,'0')}-${String(new Date().getDate()).padStart(2,'0')}`;
const url = `https://fundmobapi.eastmoney.com/FundMNewApi/FundMNRank?op=ph&dt=0&ft=all&rs=&gs=0&sc=NAVCHGRT&st=desc&sd=${sd}&ed=${ed}&qdii=&tabSubtype=,,,,,&pi=1&pn=3&dx=1&v=0.123`;
console.log('URL:', url);
https.get(url, r => {
  let data = '';
  r.on('data', c => data += c);
  r.on('end', () => {
    const j = JSON.parse(data);
    console.log('Top keys:', Object.keys(j));
    console.log('Datas type:', typeof j.Datas);
    console.log('Datas:', JSON.stringify(j.Datas)?.slice(0, 1000));
  });
});
