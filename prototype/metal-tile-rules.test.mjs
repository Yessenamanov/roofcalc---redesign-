import test from 'node:test';
import assert from 'node:assert/strict';
import {metalProfileDefaults as defaults,normalizeMetalProfile as normalize,chooseMetalLength as choose,moduleLines,MetalProfileInputError} from './metal-tile-rules.mjs';
const profile=(patch={})=>normalize({...structuredClone(defaults),...patch});
const square=n=>({n:String(BigInt(n)*BigInt(n)),d:'1'});
const at=(n,patch={})=>choose(square(n),profile(patch));
const forbidden=(from=720,to=800,includeFrom=true,includeTo=true)=>({fromMm:String(from),toMm:String(to),includeFrom,includeTo});

test('synthetic defaults remain unknown and geometric, never an order or installation PASS',()=>{
  const p=profile(),r=choose(square(740),p);
  assert.equal(r.lengthMm,740);assert.equal(r.conditionalLength,false);assert.equal(r.rulesPassed,true);
  assert.equal(r.profileStatus,'UNVERIFIED_PROFILE');assert.equal(r.phaseAnchor,'EAVE');
  assert.equal(p.orderLengthStepMm,null);assert.equal(p.lowerEndPhaseMm,null);assert.equal(p.allowUpperTrim,'UNKNOWN');
  assert.ok(Object.isFrozen(defaults.forbiddenIntervals));assert.ok(Object.isFrozen(r.warnings));
  assert.deepEqual(moduleLines(740,p),[50,400]);
  assert.deepEqual(moduleLines(1100,p),[50,400,750,1100]);
  assert.deepEqual(moduleLines(740,p),moduleLines(740,p));
});

test('350-mm module does not become a length lattice; explicit 10-mm lattice skips [720,800]',()=>{
  const rules={orderLengthStepMm:'10',orderLengthOriginMm:'0',forbiddenIntervals:[forbidden()]};
  for(const [required,expected]of [[710,710],[720,810],[740,810],[800,810],[810,810]]){
    const r=at(required,rules);assert.equal(r.rulesPassed,true);assert.equal(r.lengthMm,expected);
  }
  assert.equal(at(741,{orderLengthStepMm:'10',orderLengthOriginMm:'0'}).lengthMm,750);
  assert.equal(at(741,{modulePitchMm:'350',modulePhaseMm:'50'}).lengthMm,741);
});

test('origin is an independent lattice datum including negative k, with no default origin',()=>{
  assert.equal(at(740,{orderLengthStepMm:'10',orderLengthOriginMm:'7'}).lengthMm,747);
  assert.equal(at(35,{orderLengthStepMm:'10',orderLengthOriginMm:'100'}).lengthMm,40);
  const unknown=at(741,{orderLengthStepMm:'10'});assert.equal(unknown.lengthMm,741);
  assert.equal(unknown.conditionalLength,false);assert.ok(unknown.warnings.some(s=>s.includes('Начало сетки неизвестно')));
});

test('exact squared comparisons survive a radical rounded down to an integer by Number',()=>{
  const p=profile({orderLengthStepMm:'10',orderLengthOriginMm:'0'});
  const justAbove={n:'547600000000000000000000000000000001',d:'1000000000000000000000000000000'};
  assert.equal(Math.sqrt(Number(justAbove.n)/Number(justAbove.d)),740);
  assert.equal(choose(justAbove,p).lengthMm,750);
  assert.equal(choose({n:'547599999999999999999999999999999999',d:justAbove.d},p).lengthMm,740);
  const denied=choose(justAbove,profile({maxMm:'740'}));assert.equal(denied.rulesPassed,false);
});

test('all interval boundaries are exact; open upper boundary admits its endpoint',()=>{
  for(const includeFrom of [false,true])for(const includeTo of [false,true]){
    const rules={forbiddenIntervals:[forbidden(720,800,includeFrom,includeTo)]};
    assert.equal(at(720,rules).rulesPassed,!includeFrom||!includeTo);
    assert.equal(at(800,rules).rulesPassed,!includeTo);
    if(!includeTo)assert.equal(at(740,rules).lengthMm,800);
    const grid={...rules,orderLengthStepMm:'10',orderLengthOriginMm:'0'};
    assert.equal(at(720,grid).lengthMm,includeFrom?(includeTo?810:800):720);
    assert.equal(at(800,grid).lengthMm,includeTo?810:800);
  }
  const r=at(740,{forbiddenIntervals:[forbidden()]});assert.equal(r.rulesPassed,false);
  assert.equal(r.code,'EXPLICIT_LENGTH_RULES_FAILED');assert.equal(r.lengthMm,740);
  assert.match(r.reason,/нет наименьшей/);
});

test('overlapping intervals form a union; holes consisting of one allowed endpoint remain available',()=>{
  assert.equal(at(740,{forbiddenIntervals:[forbidden(),forbidden(790,900,true,false)]}).lengthMm,900);
  assert.equal(at(740,{forbiddenIntervals:[forbidden(720,800,true,false),forbidden(800,900,false,true)]}).lengthMm,800);
  assert.equal(at(740,{orderLengthStepMm:'10',orderLengthOriginMm:'0',forbiddenIntervals:[forbidden(800,850),forbidden()]}).lengthMm,860);
  assert.equal(at(800,{forbiddenIntervals:[forbidden(800,800)]}).rulesPassed,false);
});

test('min, max and no available length preserve geometric diagnostic on failure',()=>{
  assert.equal(at(740,{minMm:'755',orderLengthStepMm:'10',orderLengthOriginMm:'7'}).lengthMm,757);
  const denied=at(740,{maxMm:'800',orderLengthStepMm:'10',orderLengthOriginMm:'0',forbiddenIntervals:[forbidden()]});
  assert.equal(denied.rulesPassed,false);assert.equal(denied.lengthMm,740);assert.match(denied.reason,/до max/);
  assert.equal(at(810,{maxMm:'800'}).rulesPassed,false);
  assert.equal(at(740,{minMm:'800',maxMm:'800'}).lengthMm,800);
});

test('explicit uncut lower and upper phases use the same eave anchor',()=>{
  const ends={modulePitchMm:'350',modulePhaseMm:'50',lowerEndPhaseMm:'300',upperEndPhaseMm:'0',allowLowerTrim:'NO',allowUpperTrim:'NO'};
  assert.equal(at(740,ends).lengthMm,750);
  assert.equal(at(750,ends).lengthMm,750);
  assert.equal(at(751,ends).lengthMm,1100);
  assert.equal(at(740,{...ends,lowerEndPhaseMm:'0'}).rulesPassed,false);
  assert.equal(at(740,{...ends,lowerEndPhaseMm:'0',allowLowerTrim:'YES'}).rulesPassed,true);
  assert.equal(at(740,{...ends,lowerEndPhaseMm:'0',allowLowerTrim:'UNKNOWN'}).rulesPassed,false);
  assert.equal(at(741,{...ends,allowUpperTrim:'YES'}).lengthMm,741);
  assert.equal(at(740,{...ends,modulePhaseMm:''}).rulesPassed,false);
  assert.equal(at(740,{...ends,modulePitchMm:''}).rulesPassed,false);
});

test('independent module end and order length congruences combine or fail explicitly',()=>{
  const base={upperEndPhaseMm:'0',allowUpperTrim:'NO',orderLengthStepMm:'10',orderLengthOriginMm:'0'};
  assert.equal(at(740,base).lengthMm,750);
  assert.equal(at(740,{...base,orderLengthOriginMm:'5'}).rulesPassed,false);
  assert.equal(at(740,{...base,maxMm:'749'}).rulesPassed,false);
  assert.equal(at(740,{...base,modulePitchMm:'7',modulePhaseMm:'3',upperEndPhaseMm:'1',orderLengthStepMm:'6',orderLengthOriginMm:'2'}).lengthMm,746);
});

test('independent bounded enumeration matches minimal explicit lattice/end/interval lengths',()=>{
  for(let seed=0;seed<180;seed++){
    const pitch=3+seed%13,phase=seed%pitch,upper=(seed*3)%pitch,step=2+seed%11,origin=(seed*7)%30,required=15+seed%150;
    const intervals=[forbidden(25+seed%35,65+seed%35,seed%2===0,seed%3===0),forbidden(110,130)];
    const patch={modulePitchMm:String(pitch),modulePhaseMm:String(phase),upperEndPhaseMm:String(upper),allowUpperTrim:'NO',
      orderLengthStepMm:String(step),orderLengthOriginMm:String(origin),maxMm:'400',forbiddenIntervals:intervals};
    let expected=null;for(let x=required;x<=400;x++){
      if((x-origin)%step!==0||((x-phase)%pitch+pitch)%pitch!==upper)continue;
      if(intervals.some(i=>(x>+i.fromMm||x===+i.fromMm&&i.includeFrom)&&(x<+i.toMm||x===+i.toMm&&i.includeTo)))continue;
      expected=x;break;
    }
    const r=at(required,patch);assert.equal(r.rulesPassed,expected!==null,'seed '+seed);
    if(expected!==null)assert.equal(r.lengthMm,expected,'seed '+seed);
  }
});

test('unknown phase is not fabricated and module rendering rejects excessive resources',()=>{
  assert.deepEqual(moduleLines(900,profile({modulePhaseMm:''})),[]);
  assert.deepEqual(moduleLines(900,profile({modulePitchMm:''})),[]);
  assert.deepEqual(moduleLines(49,profile()),[]);
  assert.throws(()=>moduleLines(3000,profile({modulePitchMm:'1',modulePhaseMm:'0'})),e=>e.status==='UNSUPPORTED');
  assert.throws(()=>moduleLines(Infinity,profile()),MetalProfileInputError);
});

test('strict DTO validation rejects typo fields, coercions, sparse arrays, accessors and invalid bounds',()=>{
  const invalid=[{foo:'1'},{grossWidthMm:1150},{workingWidthMm:'1151'},{minMm:'900',maxMm:'800'},{modulePhaseMm:'350'},
    {modulePitchMm:'0'},{modulePhaseMm:'-1'},{grossWidthMm:'100001'},{allowUpperTrim:true},{installationDirection:'RIGHT'},
    {forbiddenIntervals:[{...forbidden(),includeFrom:'false'}]},{forbiddenIntervals:[forbidden(800,720)]},
    {forbiddenIntervals:[forbidden(800,800,false,false)]},{forbiddenIntervals:new Array(1)}];
  for(const p of invalid)assert.throws(()=>profile(p),MetalProfileInputError);
  let reads=0;const accessor={...defaults};Object.defineProperty(accessor,'minMm',{enumerable:true,get(){reads++;return '';}});
  assert.throws(()=>normalize(accessor),MetalProfileInputError);assert.equal(reads,0);
  const hidden={...defaults};Object.defineProperty(hidden,'unverifiedOrderPermission',{value:true});
  assert.throws(()=>normalize(hidden),MetalProfileInputError);
  assert.throws(()=>choose({n:'1',d:'0'},profile()),MetalProfileInputError);
  assert.throws(()=>choose({n:1,d:'1'},profile()),MetalProfileInputError);
  assert.throws(()=>choose(square(740),{...profile(),orderLengthStepMm:'10'}),MetalProfileInputError);
  assert.deepEqual(choose(square(740),JSON.parse(JSON.stringify(profile()))),at(740));
});
