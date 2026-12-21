import {test} from 'node:test';
import assert from 'node:assert/strict';
import {planPricing} from '../shared/plan-pricing.mjs';

test('publishing a paid plan requires its price and currency',()=>{
  assert.equal(planPricing({free:false,available:true,price:'',currency:'EGP'}).error,'price');
  assert.equal(planPricing({free:false,available:true,price:'100',currency:''}).error,'currency');
  assert.deepEqual(planPricing({free:false,available:true,price:'١٠٠٫٥٠',currency:' egp '}),{price:100.5,currency:'EGP'});
});

test('unpublished plans can be saved without a price and free plans remain free',()=>{
  assert.deepEqual(planPricing({free:false,available:false,price:'',currency:''}),{price:null,currency:null});
  assert.deepEqual(planPricing({free:true,available:true,price:'',currency:''}),{price:0,currency:null});
  assert.equal(planPricing({free:false,available:false,price:'2.345',currency:'USD'}).error,'price');
});
