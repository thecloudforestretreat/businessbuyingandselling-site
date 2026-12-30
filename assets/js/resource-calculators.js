(function(){"use strict";function n(f,k){var e=f.elements[k];return Math.max(0,Number(String(e&&e.value||0).replace(/[^0-9.-]/g,""))||0)}function m(v){return new Intl.NumberFormat("en-US",{style:"currency",currency:"USD",maximumFractionDigits:0}).format(isFinite(v)?v:0)}function set(f,k,v){var e=f.querySelector('[data-result="'+k+'"]');if(e)e.textContent=v}function seller(f){var price=n(f,"price"),down=n(f,"down"),rate=n(f,"rate")/1200,amort=Math.max(1,n(f,"amort")*12),term=Math.min(amort,Math.max(1,n(f,"term")*12)),principal=Math.max(0,price-down),payment=rate?principal*rate*Math.pow(1+rate,amort)/(Math.pow(1+rate,amort)-1):principal/amort,balance=rate?principal*Math.pow(1+rate,term)-payment*(Math.pow(1+rate,term)-1)/rate:principal-payment*term,interest=payment*term-(principal-balance);set(f,"principal",m(principal));set(f,"payment",m(payment));set(f,"balloon",m(Math.max(0,balance)));set(f,"interest",m(Math.max(0,interest)));return [principal,payment,balance,interest].every(Number.isFinite)}function ebitda(f){var add=n(f,"owner")+n(f,"onetime")+n(f,"other"),ded=n(f,"replacement")+n(f,"recurring"),norm=Math.max(0,n(f,"reported")+add-ded),lo=n(f,"low"),hi=n(f,"high");set(f,"addbacks",m(add));set(f,"deductions",m(ded));set(f,"normalized",m(norm));set(f,"range",m(norm*Math.min(lo,hi))+" – "+m(norm*Math.max(lo,hi)))}function run(f){return f.dataset.calculator==="seller-financing"?seller(f):ebitda(f)}document.addEventListener("DOMContentLoaded",function(){document.querySelectorAll("[data-calculator]").forEach(function(f){f.addEventListener("submit",function(e){
  e.preventDefault();
  var rendered = run(f);
  if (rendered && f.dataset.calculator === "seller-financing" && window.BBAS && window.BBAS.track) {
    window.BBAS.track("calculator_submit", {
      event_category: "interaction",
      event_label: "Calculate seller financing",
      calculator_id: "seller_financing"
    });
  }
});f.addEventListener("input",function(){run(f)});f.addEventListener("reset",function(){setTimeout(function(){run(f)},0)});run(f)})})})();
