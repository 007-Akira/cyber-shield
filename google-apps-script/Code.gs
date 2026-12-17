/* Enable the advanced Google Sheets API service before running initializeSheets. */
var SCHEMA = {
 Users:['id','pseudonym','created_at','last_active_at','status'],
 Messages:['id','user_id','text','created_at','ai_label','ai_confidence','model_version','human_label','moderation_status','reviewed_at','revision'],
 Reports:['id','message_id','reporter_id','report_type','status','created_at','resolved_at'],
 Dataset:['id','message_id','text','label','approval_status','approved_at','normalization_hash'],
 XPTransactions:['id','user_id','message_id','xp_delta','reason','created_at'],
 Sessions:['token_hash','user_id','session_type','created_at','expires_at'],
 RateLimits:['key','count','expires_at'], Requests:['nonce','created_at']
};
function spreadsheetId_() {
 var id=PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
 if(!id)throw new Error('Missing SPREADSHEET_ID');return id;
}
function initializeSheets() {
 var book=SpreadsheetApp.openById(spreadsheetId_());
 Object.keys(SCHEMA).forEach(function(name){
  var sheet=book.getSheetByName(name)||book.insertSheet(name);
  if(sheet.getLastRow()===0){sheet.getRange(1,1,1,SCHEMA[name].length).setValues([SCHEMA[name]]);sheet.setFrozenRows(1);}
  else if(JSON.stringify(sheet.getRange(1,1,1,SCHEMA[name].length).getValues()[0])!==JSON.stringify(SCHEMA[name]))throw new Error('Unexpected schema in '+name+'. Back up and migrate before continuing.');
 });
}
function hex_(bytes) {return bytes.map(function(b){return ('0'+((b+256)%256).toString(16)).slice(-2);}).join('');}
function equal_(a,b) {if(typeof a!=='string'||a.length!==b.length)return false;var diff=0;for(var i=0;i<a.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i);return diff===0;}
function output_(value){return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);}
function doPost(e) {
 var lock=LockService.getScriptLock();
 try {
  var envelope=JSON.parse(e.postData.contents), props=PropertiesService.getScriptProperties();
  var secret=props.getProperty('APPS_SCRIPT_SECRET');
  if(!secret||secret.length<32)throw new Error('Missing signing secret');
  if(typeof envelope.payload!=='string'||envelope.payload.length>20000||!/^\d{13}$/.test(envelope.timestamp)||!/^[a-f0-9]{48}$/.test(envelope.nonce)||Math.abs(Date.now()-Number(envelope.timestamp))>300000)return output_({error:{status:403,code:'SIGNATURE',message:'Invalid signed request.'}});
  var signature=hex_(Utilities.computeHmacSha256Signature(envelope.timestamp+'\n'+envelope.nonce+'\n'+envelope.payload,secret,Utilities.Charset.UTF_8));
  if(!equal_(signature,envelope.signature))return output_({error:{status:403,code:'SIGNATURE',message:'Invalid signed request.'}});
  lock.waitLock(20000);
  var id=spreadsheetId_();
  var book=Sheets.Spreadsheets.get(id,{fields:'sheets(properties(sheetId,title,gridProperties))'});
  var metadata={};book.sheets.forEach(function(s){metadata[s.properties.title]=s.properties;});
  var names=Object.keys(SCHEMA);
  if(names.some(function(n){return !metadata[n];}))throw new Error('Run initializeSheets first');
  var ranges=Sheets.Spreadsheets.Values.batchGet(id,{ranges:names.map(function(n){return "'"+n+"'!A1:Z";}),valueRenderOption:'UNFORMATTED_VALUE'}).valueRanges;
  var state=ArenaEngine.emptyState(),requests=[];
  names.forEach(function(name,i){
   var values=ranges[i].values||[];
   if(JSON.stringify(values[0])!==JSON.stringify(SCHEMA[name]))throw new Error('Schema mismatch: '+name);
   var rows=values.slice(1).filter(function(row){return row[0]!==''&&row[0]!==undefined;}).map(function(row){var item={};SCHEMA[name].forEach(function(k,j){var value=row[j];item[k]=value===undefined||value===''?null:value;});return item;});
   if(name==='Requests')requests=rows;else state[name]=rows;
  });
  requests=requests.filter(function(r){return Date.parse(r.created_at)>Date.now()-300000;});
  if(requests.some(function(r){return r.nonce===envelope.nonce;}))return output_({error:{status:409,code:'REPLAY',message:'Signed request already used.'}});
  var result=ArenaEngine.execute(state,JSON.parse(envelope.payload));
  // Compact expired sessions; participant IDs are never reused.
  state.Sessions=state.Sessions.filter(function(s){return Date.parse(s.expires_at)>Date.now();});
  requests.push({nonce:envelope.nonce,created_at:new Date().toISOString()});
  state.Requests=requests;
  var operations=[];
  names.forEach(function(name){
   var rows=[SCHEMA[name]].concat(state[name].map(function(item){return SCHEMA[name].map(function(key){return item[key]===undefined||item[key]===null?'':item[key];});}));
   var meta=metadata[name],grid=meta.gridProperties;
   if(rows.length>grid.rowCount)operations.push({appendDimension:{sheetId:meta.sheetId,dimension:'ROWS',length:rows.length-grid.rowCount}});
   // stringValue stores even =, +, -, @ as literal text. No USER_ENTERED writes.
   operations.push({updateCells:{range:{sheetId:meta.sheetId,startRowIndex:0,endRowIndex:Math.max(rows.length,grid.rowCount),startColumnIndex:0,endColumnIndex:SCHEMA[name].length},rows:rows.map(function(row){return {values:row.map(function(value){return {userEnteredValue:typeof value==='number'?{numberValue:value}:{stringValue:String(value)}};})};}),fields:'userEnteredValue'}});
  });
  // One Sheets API batch is atomic: moderation, dataset changes, XP ledger, and nonce commit together.
  Sheets.Spreadsheets.batchUpdate({requests:operations},id);
  return output_({data:result});
 } catch(err) {
  if(err.status)return output_({error:{status:err.status,code:err.code,message:err.message}});
  console.error('Storage request failed');return output_({error:{status:503,code:'STORAGE_UNAVAILABLE',message:'Storage is temporarily unavailable.'}});
 } finally {if(lock.hasLock())lock.releaseLock();}
}
