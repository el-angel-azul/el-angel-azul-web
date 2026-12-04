export function csvText(value) {
  const text=String(value??'');
  return /^[\s\uFEFF]*[=+@-]|^[\t\r\n]/u.test(text) ? "'"+text : text;
}

export function csvMoney(value) {
  const cents=BigInt(value??0);
  const absolute=cents<0n?-cents:cents;
  return (cents<0n?'-':'')+String(absolute/100n)+','+String(absolute%100n).padStart(2,'0');
}

export function downloadCsv(filename, rows) {
  const csv=rows.map(row=>row.map(cell=>`"${String(cell??'').replaceAll('"','""')}"`).join(';')).join('\r\n');
  const url=URL.createObjectURL(new Blob(['\uFEFF',csv],{type:'text/csv;charset=utf-8'}));
  const download=document.createElement('a');
  download.href=url;
  download.download=filename;
  download.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}

export function csvFilters(filters) {
  return Object.entries(filters??{}).map(([key,value])=>key+'='+value).join(' · ');
}
