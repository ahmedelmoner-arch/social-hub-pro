export function planPricing({free,available,price,currency}){
  if(free)return {price:0,currency:null};
  const amount=price.trim()
    .replace(/[٠-٩]/g,digit=>String(digit.charCodeAt(0)-0x660))
    .replace(/[۰-۹]/g,digit=>String(digit.charCodeAt(0)-0x6f0))
    .replace(/٫/g,'.');
  const code=currency.trim().toUpperCase();
  if(available&&!amount)return {error:'price',message:'اكتب سعر الخطة قبل إتاحتها للشراء.'};
  if(amount&&(!/^\d+(?:\.\d{1,2})?$/.test(amount)||Number(amount)>9999999999.99)){
    return {error:'price',message:'اكتب سعرًا صالحًا من صفر لحد ٩٬٩٩٩٬٩٩٩٬٩٩٩٫٩٩، بحد أقصى رقمين بعد الفاصلة.'};
  }
  if((available||code)&&!/^[A-Z]{3}$/.test(code)){
    return {error:'currency',message:'اختار أو اكتب رمز العملة من ٣ حروف، زي EGP للجنيه المصري.'};
  }
  return {price:amount?Number(amount):null,currency:code||null};
}
