import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { wirePublicPhotoGeometrySample } from '../src/lib/public-photo-geometry-sample.mjs';
const source=readFileSync(new URL('../src/components/PublicPhotoGeometrySample.astro',import.meta.url),'utf8');
const keys=['mode','left','right','top','bottom','x','y','caption','alt'];
function node(){const attrs=new Map(),listeners=new Map();return{value:'',hidden:true,disabled:false,textContent:'',style:{},focused:false,attrs,listeners,
 get valueAsNumber(){return this.value.trim()===''?NaN:Number(this.value)},
 setAttribute(k,v){attrs.set(k,v)},removeAttribute(k){attrs.delete(k)},focus(){this.focused=true},
 addEventListener(type,fn){listeners.set(type,[...(listeners.get(type)||[]),fn])},
 fire(type){const event={preventDefault(){this.prevented=true}};for(const fn of listeners.get(type)||[])fn(event);return event}
}}
function fixture(missing=''){
 const map=new Map(['form','apply','cancel','error','status','crop','focus','summary','caption','alt'].map(key=>[`[data-pgs-${key}]`,node()]));
 const fields=Object.fromEntries(keys.map(key=>[key,node()]));
 map.get('[data-pgs-form]').querySelector=selector=>{const key=selector.match(/^\[data-pgs-input="([^"]+)"\]$/)?.[1];return key===missing?null:fields[key]||null};
 if(missing)map.delete(`[data-pgs-${missing}]`);
 const root={hidden:true,querySelector:selector=>map.get(selector)||null};
 return{root,fields,get:key=>map.get(`[data-pgs-${key}]`)};
}
test('static fixture uses scoped native controls and no photo/media nodes',()=>{
 assert.match(source,/data-public-photo-geometry-sample hidden/);
 for(const key of keys)assert.ok(source.includes(`data-pgs-input="${key}"`),key);
 assert.doesNotMatch(source,/<(?:img|video|audio|canvas)\b|type="file"|\bsrc=/);
 assert.match(source,/not a photo/);
});
test('incomplete root stays hidden and duplicate init does not bind twice',()=>{
 const incomplete=fixture('left');assert.equal(wirePublicPhotoGeometrySample(incomplete.root),false);assert.equal(incomplete.root.hidden,true);
 const f=fixture();assert.equal(wirePublicPhotoGeometrySample(f.root),true);assert.equal(f.root.hidden,false);
 assert.equal(wirePublicPhotoGeometrySample(f.root),true);assert.equal(f.get('form').listeners.get('submit').length,1);
});
test('valid stage, invalid retention, apply and cancel use isolated local metadata',()=>{
 const f=fixture();wirePublicPhotoGeometrySample(f.root);const initial=f.get('summary').textContent;
 f.fields.mode.value='free-aspect';f.fields.left.value='0.1';f.fields.caption.value='Changed caption';f.get('form').fire('input');
 assert.equal(f.get('apply').disabled,true);assert.equal(f.get('form').fire('submit').prevented,true);
 const staged=f.get('summary').textContent;assert.match(staged,/Free aspect/);assert.equal(f.get('caption').textContent,'Changed caption');assert.equal(f.get('apply').disabled,false);
 f.fields.left.value='1';f.get('form').fire('input');f.get('form').fire('submit');
 assert.equal(f.get('summary').textContent,staged);assert.equal(f.get('apply').disabled,true);assert.equal(f.fields.left.attrs.get('aria-invalid'),'true');
 f.get('cancel').fire('click');assert.equal(f.get('summary').textContent,initial);assert.equal(f.fields.left.value,'0.125');
 f.fields.mode.value='free-aspect';f.fields.caption.value='Applied';f.get('form').fire('input');f.get('form').fire('submit');f.get('apply').fire('click');
 f.fields.caption.value='Unapplied';f.get('form').fire('input');f.get('form').fire('submit');f.get('cancel').fire('click');
 assert.equal(f.fields.caption.value,'Applied');assert.equal(f.get('caption').textContent,'Applied');
});
