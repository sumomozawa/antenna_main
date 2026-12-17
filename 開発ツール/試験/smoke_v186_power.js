/* 版186 電源部接続の屋外3分配。引数でメイン・現場入力・ビューアの順にファイルを指定できる。 */
const { chromium } = require('playwright-core');
const path = require('path'), fs = require('fs'), assert = require('node:assert/strict');
const {pathToFileURL} = require('url');
const root = path.resolve(__dirname, '../../..');
const files = ['main','genba','viewer'].map((name,i) => {
  const p = process.argv[i+2] || path.join(root,'antenna_'+name,'index.html');
  return /^file:/.test(p) ? p : pathToFileURL(path.resolve(p)).href;
});
const exe = process.env.CHROME || (fs.existsSync('/opt/pw-browsers') &&
  fs.readdirSync('/opt/pw-browsers').map(d => '/opt/pw-browsers/'+d+'/chrome-linux/chrome').find(p => fs.existsSync(p))) || undefined;
(async()=>{
  const b = await chromium.launch({executablePath:exe, args:['--no-sandbox']});
  try {
    const errors = [];
    async function open(i){
      const page = await b.newPage({viewport:{width:1400,height:900}});
      page.on('pageerror', e=>errors.push(e.message));
      page.on('dialog', d=>d.accept().catch(()=>{}));
      await page.goto(files[i]);
      await page.waitForLoadState('load');
      return page;
    }
    const field = await open(1);
    const mob = await field.evaluate(()=>{
      M = freshModel(); ensureModelShape(M);
      Object.assign(M, {power_pos:'outside', outer_splitter:'sp_2cw', amplifier:'amp_3u43'});
      openState.power=true; render();
      const sel=document.querySelector('select[data-fld="ext_power_conn"]');
      const def=sel.value;
      sel.value='splitter_3'; sel.dispatchEvent(new Event('change',{bubbles:true}));
      const data=buildState(), reopened=modelFromCaseState(data,true);
      return {def, pick:data.ext_power_conn, read:reopened.ext_power_conn, ant:data.outer_splitter,
        labels:wireEntries().filter(e=>['amp_to_wpsp','wpsp_to_wall'].includes(e.key)).map(e=>e.label)};
    });
    assert.deepEqual(mob,{def:'splitter_2',pick:'splitter_3',read:'splitter_3',ant:'sp_2cw',
      labels:['増幅器→3分配器WP','3分配器WP→壁（外壁貫通）']},'現場入力・配線名・保存');
    await field.close();
    for(const i of [0,2]){
      const page=await open(i);
      const result=await page.evaluate((viewer)=>{
        const el=id=>document.getElementById(id);
        const node=k=>document.querySelector('#diagram g[data-nodekey="'+k+'"]');
        const base=Object.assign(blankCaseState(),{power_pos:'outside',ext_power_conn:'splitter_2',
          amplifier:'amp_3u43',outer_splitter:'sp_2cw',ch46:'yes',cable_s5cfb_power:'10',use_fa:'no'});
        const check=(ok,msg)=>{if(!ok)throw new Error(msg)};
        const load=d=>{applyStateData({...d});rebuild()};
        const rows=d=>buildBOMForData(d,{}).filter(x=>x.note.startsWith('外部電源用'));
        load(base);
        const options=Array.from(el('ext_power_conn').options).map(o=>o.value);
        check(options.join(',')==='splitter_2,splitter_3,direct','電源部接続の選択肢');
        check(rows(base).length===1 && rows(base)[0].id==='sp_2cw' && !el('diagram').textContent.includes('別系統へ'),'2分配の互換性');
        if(!viewer){
          for(let n=0;n<2;n++)node('out_power_2sp').dispatchEvent(new MouseEvent('click',{bubbles:true}));
          const opt=document.querySelector('#product-modal-body button[data-value="splitter_3"]');
          check(opt && opt.textContent.includes('屋外3分配'),'系統図で電源部接続を編集できる');
          opt.click();
        }else load({...base,ext_power_conn:'splitter_3'});
        const state=collectState();
        check(state.ext_power_conn==='splitter_3' && state.outer_splitter==='sp_2cw','主系統と独立して保存');
        load(base); load(state);
        const power=node('out_power_2sp');
        check(power.getAttribute('data-id')==='sp_3cw' && power.textContent.includes('SP3CW') &&
          node('outer_sp').getAttribute('data-id')==='sp_2cw' && el('diagram').textContent.includes('別系統へ'),'再読込した系統図');
        const bom=buildBOMForData(state,{}), sp=rows(state);
        check(sp.length===1 && sp[0].id==='sp_3cw' && sp[0].qty===1 &&
          bom.filter(x=>x.id==='sp_2cw').length===1,'主系統と電源部に1個ずつ計上');
        check(buildBOM(getInputs(),{}).some(x=>x.id==='sp_3cw'),'画面から積算');
        const cable=bom.find(x=>x.note==='外部電源 電源部→3分配器WP');
        check(cable && cable.qty===10 && !bom.some(x=>x.note.includes('2分配器WP')),'電源・次段の配線');
        check(syncBomQtyToInput(cable,7) && el('cable_s5cfb_power').value==='7','積算から電源用ケーブル長を変更');
        check(!buildBOMForData({...state,wire_overrides:{ext_s5cfb:true}},{}).some(x=>x.note===cable.note),'既存線は除外');
        renderChosho();
        check(el('chosho-power-pos-view').textContent.includes('3分配器使用'),'調書の表示');
        const direct={...base,ext_power_conn:'direct'}; load(direct);
        check(!node('out_power_2sp') && !rows(direct).length,'直結は分配器なし');
        check(!rows({...state,power_pos:'tv'}).length,'屋外以外に計上しない');
        check(!rows({...state,apt_units:'3',apt_idx:'2',apt_common:'yes'}).length,'共用部は代表のみ');
        const old={...base};delete old.ext_power_conn;
        load(state);load(old);
        check(el('ext_power_conn').value==='splitter_2' && rows(old)[0].id==='sp_2cw','古い戸別');
        load(state);applyPresetData(old);
        check(el('ext_power_conn').value==='splitter_2','古いプリセット');
        return APP_VERSION;
      },i===2);
      console.log(i===0?'メイン':'ビューア',result,'OK');
      await page.close();
    }
    assert.deepEqual(errors,[]);
    console.log('PASS');
  } finally {await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
