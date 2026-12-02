import assert from 'node:assert/strict';
import test from 'node:test';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import worker from '../server/worker.mjs';
import {advanceLakeGames,lakeGameView,playLakeGame} from '../public/lake-games.mjs';
import {newFarm,newRoom} from '../public/game.mjs';

const request=(action,fields={})=>({requestId:crypto.randomUUID(),action,...fields});
function matchFor(game,random=()=>0){
  const time=1_000, room=newRoom(time);
  room.farms={a:newFarm('a','Vườn A',time),b:newFarm('b','Vườn B',time)};
  const play=(id,input)=>playLakeGame(room,id,input,time,{nearLake:true,random});
  const invite=request('lakeInvite',{target:'b',item:game,amount:10});
  play('a',invite);
  play('b',request('lakeAccept',{target:invite.requestId}));
  const match=room.lakeMatches[invite.requestId];
  return {room,match,time,move(fields){
    return play(match.players[match.turn],request('lakeMove',{target:match.id,move:match.move,...fields}));
  }};
}

test('Caro settles exactly one pot and preserves integer balances',()=>{
  const {room,match,move}=matchFor('caro');
  assert.equal(room.farms.a.wellness.stamina,78);
  assert.throws(()=>move({index:169}),/Ô cờ/);
  for(const index of [0,13,1,14,2,15,3,16,4])move({index});
  assert.equal(match.winner,0);
  assert.equal(room.farms.a.coins,108);
  assert.equal(room.farms.b.coins,90);
  assert.equal(room.village.fund,2);
  assert.throws(()=>move({index:5}),/đã kết thúc/);
});

test('Ô ăn quan validates the player side, sows in both directions and scores the officers',()=>{
  const {match,move}=matchFor('quan');
  assert.throws(()=>move({index:7,source:'1'}),/ô dân/);
  move({index:5,source:'1'});
  move({index:9,source:'-1'});
  assert.equal(match.move,2);
  assert.ok(match.board.pits.every(Number.isInteger));
  const board=match.board;
  board.pits=[0,1,0,0,0,0,0,0,0,0,0,0];
  board.officers=[false,true];
  board.scores=[0,0];
  board.pits[4]=1;
  move({index:4,source:'1'});
  assert.equal(match.status,'play');
  // The next side is replenished, and a move skipping an empty pit can take a quan.
  assert.ok(match.board.pits.slice(7).some(Boolean));
  match.board.pits=[0,0,0,0,0,0,0,0,0,1,0,0];
  move({index:9,source:'-1'});
  assert.equal(match.status,'done');
  assert.equal(match.winner,1);
});

test('Bầu cua hides pending choices and splits ties after exactly three rounds',()=>{
  const {room,match,move}=matchFor('bau');
  for(let i=0;i<3;i++){
    move({index:0});
    assert.equal(lakeGameView(room,'b')[0].board.picked,null);
    move({index:0});
  }
  assert.equal(match.winner,null);
  assert.deepEqual(match.summary.scores,[9,9]);
  assert.equal(room.farms.a.coins,99);
  assert.equal(room.farms.b.coins,99);
  assert.equal(room.village.fund,2);
});

test('Tiến lên reveals only the viewer hand and validates combinations, pass and timeout',()=>{
  const {room,match,time,move}=matchFor('cards');
  const board=lakeGameView(room,'a')[0].board;
  assert.equal(board.hand.length,13);
  assert.equal(board.remaining,13);
  assert.ok(!('hands' in board));
  assert.throws(()=>move({item:'pass'}),/mở vòng/);
  assert.throws(()=>move({item:'51,51'}),/còn trên tay/);
  move({item:String(board.hand[0])});
  move({item:'pass'});
  assert.equal(lakeGameView(room,'a')[0].board.pile,null);
  assert.equal(advanceLakeGames(room,time+74),false);
  assert.equal(advanceLakeGames(room,time+75),true);
  assert.equal(match.winner,1);
  assert.equal(advanceLakeGames(room,time+76),false);
  assert.equal(room.village.fund,2);
});

test('a room survives results, changes games only after the other seat confirms and closes on leave',()=>{
  const {room,match,time}=matchFor('caro');
  const act=(side,action,fields={})=>playLakeGame(room,side,request(action,{target:match.id,...fields}),time,{random:()=>0});
  const firstId=match.id;
  act('a','lakePropose',{item:'bau',amount:20});
  const proposal=match.proposal.id;
  assert.equal(match.game,'caro');
  assert.throws(()=>act('b','lakeReady',{item:proposal}),/đã thay đổi/);
  assert.equal(room.farms.a.coins,90);
  act('b','lakeForfeit');
  assert.equal(match.roomOpen,true);
  assert.equal(match.deadline,undefined);
  assert.throws(()=>act('b','lakeReady'),/đã thay đổi/);
  assert.equal(match.proposal.id,proposal);
  assert.equal(room.farms.a.coins,108);
  assert.throws(()=>act('a','lakeReady',{item:proposal}),/đã thay đổi/);
  assert.throws(()=>act('b','lakeReady',{item:'old'}),/đã thay đổi/);
  act('b','lakeReady',{item:proposal});
  assert.equal(match.id,firstId);
  assert.equal(match.game,'bau');
  assert.equal(room.farms.a.coins,88);
  assert.equal(room.farms.b.wellness.stamina,58);
  assert.throws(()=>act('a','lakeMove',{move:0,index:0}),/Lượt chơi/);
  assert.throws(()=>act('b','lakeLeave',{source:'done'}),/đã đổi/);
  act('b','lakeLeave',{source:'play'});
  assert.equal(match.roomOpen,false);
  assert.equal(match.winner,0);
  assert.equal(room.village.fund,6);
});

test('two authenticated players can reconnect to a match and a replay cannot debit or settle twice',async()=>{
  const db=new DatabaseSync(':memory:');
  try{
    for(const file of ['0000_rooms','0001_scene_social','0002_accounts'])db.exec(readFileSync(new URL('../drizzle/'+file+'.sql',import.meta.url),'utf8'));
    const DB={prepare(sql){const query=db.prepare(sql);return {bind(...values){return {
      first:async()=>query.get(...values),all:async()=>({results:query.all(...values)}),run:async()=>({meta:query.run(...values)}),
    };}};}};
    const api=async(path,body,session)=>{
      const headers=session?{authorization:'Bearer '+session.token,'x-room-code':session.code}:{};
      const init=body?{method:'POST',headers,body:JSON.stringify(body)}:{headers};
      const response=await worker.fetch(new Request('https://farm.test/api/'+path,init),{DB});
      return {status:response.status,...await response.json()};
    };
    const a=await api('join',{name:'Vườn A'}),b=await api('join',{name:'Vườn B',code:a.code}),c=await api('join',{name:'Vườn C',code:a.code});
    const enter=player=>api('scene',{area:'lake',pose:{x:170,y:190,facing:'up',walking:false}},player);
    const invite=request('lakeInvite',{target:b.state.me.id,item:'caro',amount:20});
    assert.equal((await api('action',invite,a)).status,400);
    await enter(a);
    assert.equal((await api('action',invite,a)).status,200);
    assert.equal((await api('state',null,c)).state.lakeGames.length,0);
    const accept=request('lakeAccept',{target:invite.requestId});
    assert.equal((await api('action',accept,b)).status,400);
    await enter(b);
    const responses=await Promise.all([api('action',accept,b),api('action',accept,b)]);
    assert.ok(responses.every(response=>response.status===200&&response.state.me.coins===80));
    const restored=(await api('state',null,a)).state.lakeGames[0];
    const current=restored.turn===0?a:b;
    const move=request('lakeMove',{target:restored.id,index:0,move:0});
    assert.equal((await api('action',move,current)).status,200);
    assert.equal((await api('action',{...move,requestId:crypto.randomUUID()},current)).status,400);
    const quit=request('lakeForfeit',{target:restored.id});
    const quits=await Promise.all([api('action',quit,b),api('action',quit,b)]);
    assert.ok(quits.every(response=>response.status===200));
    const finished=(await api('state',null,a)).state;
    assert.equal(finished.lakeGames[0].reason,'quit');
    assert.equal(finished.me.coins,116);
    assert.equal(finished.village.fund,4);
  }finally{db.close();}
});
