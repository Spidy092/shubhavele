import Razorpay from 'razorpay';
import {randomUUID} from 'node:crypto';
import {pathToFileURL} from 'node:url';

// Query only a fresh receipt. Never print merchant data, credentials or SDK errors.
export async function checkTestAccount(env){
 const {RAZORPAY_KEY_ID:key_id,RAZORPAY_KEY_SECRET:key_secret}=env;
 if(!/^rzp_test_[A-Za-z0-9]+$/.test(key_id||'')||!key_secret)return 400;
 try{
  const client=new Razorpay({key_id,key_secret});
  const result=await client.orders.all({receipt:'shv_'+randomUUID().replaceAll('-',''),count:1});
  return result?.entity==='collection'&&result.count===0?200:502;
 }catch(e){return e?.statusCode===401?401:502;}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const status=await checkTestAccount(process.env);
 console.log('Razorpay Test API check',status);
 process.exitCode=status===200?0:1;
}
