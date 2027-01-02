// Run in a private terminal. Values stay in this process, never in argv or dotfiles.
import {stdin,stdout} from 'node:process';
import {createInterface} from 'node:readline/promises';
import {Writable} from 'node:stream';
import {access} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {cli,fixtureEmail} from './razorpay-standard-checkout-local-mount.mjs';
import {verifyCustomerWorkspaceArtifact} from '../../src/lib/customer-workspace-static-build.mjs';

async function start(){
 if(!stdin.isTTY||!stdout.isTTY)throw Error('Run in a private terminal.');
 const dist=new URL('../../dist/',import.meta.url);
 await verifyCustomerWorkspaceArtifact(dist);
 console.log('Razorpay Test Mode only. Use test instruments. No live credentials.');
 let hidden=false;
 const output=new Writable({write(chunk,encoding,cb){if(hidden)cb();else stdout.write(chunk,encoding,cb);}});
 const terminal=createInterface({input:stdin,output,terminal:true,historySize:0});
 const ask=async(label,privateValue=false)=>{
  stdout.write(label+' ');
  hidden=privateValue;
  try{return (await terminal.question('')).trim();}
  finally{if(hidden)stdout.write('\n');hidden=false;}
 };
 const config={RAZORPAY_STATIC_DIST:fileURLToPath(dist)};
 try{
  config.LOCAL_TEST_TLS_CERT_PATH=await ask('Trusted 127.0.0.1 certificate path');
  config.LOCAL_TEST_TLS_KEY_PATH=await ask('Matching TLS private key path');
  await Promise.all([access(config.LOCAL_TEST_TLS_CERT_PATH),access(config.LOCAL_TEST_TLS_KEY_PATH)]);
  const amount=await ask('Test price in paise (whole number)');
  const days=await ask('Test plan duration in days');
  if(!/^[1-9][0-9]{2,8}$/.test(amount)||Number(amount)>100000000||
     !/^[1-9][0-9]{0,4}$/.test(days)||Number(days)>36500)throw Error();
  config.PAYMENT_PRICE_PAISA=amount;
  config.TEST_HOSTING_OFFER=JSON.stringify({version:'test-owner',days:Number(days)});
  config.RAZORPAY_TEST_OFFER_KEY='test-owner.'+days+'.INR.'+amount;
  config.RAZORPAY_TEST_MERCHANT_REF=await ask('Test merchant reference');
  config.RAZORPAY_TEST_KEY_ID=await ask('Test key ID',true);
  if(!/^rzp_test_[A-Za-z0-9]+$/.test(config.RAZORPAY_TEST_KEY_ID))throw Error();
  config.RAZORPAY_TEST_KEY_SECRET=await ask('Test key secret',true);
  console.log('Local checkout account',fixtureEmail);
  config.LOCAL_TEST_OWNER_PASSWORD=await ask('Choose a new local password (12–128 characters)',true);
 }finally{terminal.close();}
 return cli(['--owner-test-provider'],config);
}
try{process.exitCode=await start();}
catch{console.error('Checkout did not start. Use a private terminal, a current build, trusted local TLS files and valid test settings.');process.exitCode=1;}
