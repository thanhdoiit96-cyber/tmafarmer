import {spendWork,wellnessAt,workBlock} from './wellness.mjs';
import {creditVillageFund} from './village.mjs';

export const lakeGames={
  caro:{name:'Caro',stamina:22},
  quan:{name:'Ô ăn quan',stamina:25},
  bau:{name:'Bầu cua',stamina:20},
  cards:{name:'Tiến lên miền Nam',stamina:28},
};
export const lakeTurnSeconds=75;
export const lakeStakes=[0,10,20,50,100];
export const bauFaces=['Bầu','Cua','Tôm','Cá','Gà','Nai'];
const boardSize=13;
const inviteSeconds=120;
const stakeCost=game=>({water:0,food:0,stamina:lakeGames[game].stamina});
const other=side=>1-side;
const integer=(value,min,max)=>Number.isInteger(value)&&value>=min&&value<=max;
const randomInt=max=>{
  const buffer=new Uint32Array(1), limit=2**32-(2**32%max);
  do crypto.getRandomValues(buffer);while(buffer[0]>=limit);
  return buffer[0]%max;
};
const quanSides=[[1,2,3,4,5],[7,8,9,10,11]];
const officer=index=>index===0||index===6;
const wrapPit=index=>(index+12)%12;

function opening(game,random){
  if(game==='caro')return {cells:{},moves:0};
  if(game==='quan')return {pits:[0,5,5,5,5,5,0,5,5,5,5,5],officers:[true,true],scores:[0,0]};
  if(game==='bau')return {scores:[0,0],picks:[null,null],rounds:[]};
  const deck=Array.from({length:52},(_,i)=>i);
  for(let i=deck.length-1;i>0;i--){
    const j=random(i+1);
    [deck[i],deck[j]]=[deck[j],deck[i]];
  }
  return {hands:[deck.slice(0,13),deck.slice(13,26)].map(hand=>hand.sort((a,b)=>a-b)),pile:null,played:0};
}

function finish(room,match,winner,reason,time){
  const pot=match.stake*2, fee=pot/10;
  creditVillageFund(room,fee);
  if(winner===null){
    for(const id of match.players)if(room.farms[id])room.farms[id].coins+=(pot-fee)/2;
  }else if(room.farms[match.players[winner]])room.farms[match.players[winner]].coins+=pot-fee;
  match.status='done';
  match.roomOpen??=true;
  match.winner=winner;
  match.reason=reason;
  match.fee=fee;
  match.finishedAt=time;
  delete match.board;
  delete match.deadline;
  delete match.turn;
}

export function advanceLakeGames(room,time){
  if(!room.lakeMatches)return false;
  let changed=false;
  for(const match of Object.values(room.lakeMatches)){
    const present=match.players.map(id=>Object.hasOwn(room.farms,id));
    if(match.status==='done'&&!match.roomOpen&&match.finishedAt<=time-86400||
      match.status==='invite'&&(time>=match.deadline||present.includes(false))){
      delete room.lakeMatches[match.id];changed=true;
    }else if(match.status==='play'&&present.includes(false)){
      finish(room,match,present.indexOf(true),'left',time);
      match.roomOpen=false;delete match.proposal;changed=true;
    }else if(match.status==='play'&&time>=match.deadline){
      finish(room,match,other(match.turn),'timeout',time);changed=true;
    }else if(match.roomOpen&&present.includes(false)){
      match.roomOpen=false;delete match.proposal;changed=true;
    }
  }
  const completed=Object.values(room.lakeMatches).filter(match=>match.status==='done'&&!match.roomOpen).sort((a,b)=>b.finishedAt-a.finishedAt);
  for(const match of completed.slice(36)){delete room.lakeMatches[match.id];changed=true;}
  return changed;
}

export function lakeGameView(room,id){
  return Object.values(room.lakeMatches??{}).filter(match=>match.players.includes(id)).reverse().map(match=>{
    const side=match.players.indexOf(id), opponent=match.players[other(side)];
    const {board,...details}=match;
    let visible=board;
    if(board&&match.game==='cards')visible={hand:board.hands[side],remaining:board.hands[other(side)].length,pile:board.pile,played:board.played};
    if(board&&match.game==='bau')visible={scores:board.scores,picked:board.picks[side],rounds:board.rounds};
    return {...details,side,opponent,name:room.farms[opponent]?.name??'Thành viên đã rời làng',avatar:room.farms[opponent]?.avatar,board:visible};
  });
}

function caroMove(board,side,index,check){
  check(integer(index,0,boardSize**2-1)&&board.cells[index]===undefined,'Ô cờ không hợp lệ hoặc đã có quân.');
  board.cells[index]=side;
  board.moves++;
  const row=Math.floor(index/boardSize), col=index%boardSize;
  for(const [dr,dc] of [[0,1],[1,0],[1,1],[1,-1]]){
    let count=1;
    for(const sign of [-1,1]){
      let r=row+sign*dr,c=col+sign*dc;
      while(integer(r,0,boardSize-1)&&integer(c,0,boardSize-1)&&board.cells[r*boardSize+c]===side){
        count++;r+=sign*dr;c+=sign*dc;
      }
    }
    if(count>=5)return side;
  }
  return board.moves===boardSize**2?null:undefined;
}

function quanMove(board,side,index,direction,check){
  const {pits,officers,scores}=board;
  check(quanSides[side].includes(index)&&pits[index]>0&&[-1,1].includes(direction),'Chọn ô dân còn quân và hướng rải.');
  let cursor=index;
  const visited=new Set();
  while(!officer(cursor)&&pits[cursor]){
    const position=cursor+':'+pits.join(',');
    if(visited.has(position))break;
    visited.add(position);
    let seeds=pits[cursor];pits[cursor]=0;
    while(seeds-->0){cursor=wrapPit(cursor+direction);pits[cursor]++;}
    cursor=wrapPit(cursor+direction);
  }
  const occupied=pit=>pits[pit]>0||officer(pit)&&officers[pit===0?0:1];
  while(!occupied(cursor)){
    const next=wrapPit(cursor+direction);
    if(!occupied(next))break;
    scores[side]+=pits[next];pits[next]=0;
    if(officer(next)&&officers[next===0?0:1]){
      officers[next===0?0:1]=false;scores[side]+=10;
    }
    cursor=wrapPit(next+direction);
  }
  if(!officers.some(Boolean)){
    quanSides.forEach((indices,owner)=>{for(const pit of indices)scores[owner]+=pits[pit];});
    return scores[0]===scores[1]?null:Number(scores[1]>scores[0]);
  }
  const coming=quanSides[other(side)];
  if(coming.every(pit=>pits[pit]===0)){
    for(const pit of coming)pits[pit]=1;
    scores[other(side)]-=5;
  }
}

function bauMove(board,side,index,random,check){
  check(integer(index,0,bauFaces.length-1),'Chọn một con vật.');
  board.picks[side]=index;
  if(board.picks.includes(null))return;
  const dice=Array.from({length:3},()=>random(bauFaces.length));
  board.picks.forEach((pick,player)=>{board.scores[player]+=dice.filter(face=>face===pick).length;});
  board.rounds.push({picks:board.picks,dice});
  board.picks=[null,null];
  if(board.rounds.length===3)return board.scores[0]===board.scores[1]?null:Number(board.scores[1]>board.scores[0]);
}

function combination(cards){
  const counts=new Map();
  for(const card of cards){const rank=Math.floor(card/4);counts.set(rank,(counts.get(rank)??0)+1);}
  const ranks=[...counts.keys()], size=cards.length, high=cards.at(-1), rank=ranks.at(-1);
  if(ranks.length===1)return {type:'same',size,high,rank};
  const sequence=rank<12&&ranks.every((value,i)=>value===ranks[0]+i);
  if(sequence&&size>=3&&ranks.length===size)return {type:'run',size,high,rank};
  if(sequence&&size>=6&&ranks.length*2===size&&[...counts.values()].every(count=>count===2))return {type:'pairs',size,high,rank};
  return null;
}
function beats(next,prior){
  if(next.type===prior.type&&next.size===prior.size&&next.high>prior.high)return true;
  if(prior.type!=='same'||prior.rank!==12)return false;
  return next.type==='same'&&next.size===4&&prior.size===1||
    next.type==='pairs'&&((next.size===6&&prior.size===1)||(next.size>=8&&prior.size<=2));
}
function cardMove(board,side,item,check){
  if(item==='pass'){
    check(board.pile,'Bạn đang mở vòng mới nên cần đánh bài.');
    board.pile=null;
    return;
  }
  const cards=typeof item==='string'&&/^\d{1,2}(?:,\d{1,2}){0,12}$/.test(item)?item.split(',').map(Number).sort((a,b)=>a-b):[];
  const hand=board.hands[side];
  check(cards.length&&new Set(cards).size===cards.length&&cards.every(card=>hand.includes(card)),'Chọn lá bài còn trên tay.');
  const combo=combination(cards);
  check(combo&&(!board.pile||beats(combo,combination(board.pile))),'Bộ bài này chưa hợp lệ hoặc chưa đè được bài trên bàn.');
  board.hands[side]=hand.filter(card=>!cards.includes(card));
  board.pile=cards;board.played++;
  if(!board.hands[side].length)return side;
}

export const isLakeGameAction=action=>['lakeInvite','lakeAccept','lakeDecline','lakeMove','lakeForfeit','lakePropose','lakeReady','lakeCancelRound','lakeLeave'].includes(action);
export function playLakeGame(room,id,input,time,{nearLake,ErrorType=Error,random=randomInt}={}){
  const check=(condition,message)=>{if(!condition)throw new ErrorType(message);};
  const matches=room.lakeMatches??={};
  const active=player=>Object.values(matches).some(match=>(match.roomOpen||match.status==='play')&&match.players.includes(player));
  const {action,target,item,amount,index,source}=input;
  if(action==='lakeInvite'){
    check(nearLake,'Hãy ra Ao làng để gửi lời mời.');
    check(target!==id&&Object.hasOwn(room.farms,target),'Chọn một thành viên cùng làng.');
    check(Object.hasOwn(lakeGames,item)&&lakeStakes.includes(amount),'Trò chơi hoặc mức cược không hợp lệ.');
    check(!active(id)&&!active(target),'Một người đang có trận chưa kết thúc.');
    check(!Object.values(matches).some(match=>match.status==='invite'&&match.players[0]===id),'Bạn đang có một lời mời chờ phản hồi.');
    const farm=room.farms[id];
    const blocked=workBlock(wellnessAt(farm,time),stakeCost(item),time);
    check(!blocked,blocked);
    check(farm.coins>=amount,'Bạn chưa đủ xu để đặt cược.');
    matches[input.requestId]={id:input.requestId,players:[id,target],game:item,stake:amount,status:'invite',deadline:time+inviteSeconds};
    return 'Đã gửi lời mời chơi '+lakeGames[item].name+'.';
  }
  const match=Object.hasOwn(matches,target)?matches[target]:null;
  check(match?.players.includes(id),'Lời mời hoặc trận này đã kết thúc. Hãy tải lại bàn chơi.');
  const side=match.players.indexOf(id);
  if(action==='lakeDecline'){
    check(match.status==='invite','Lời mời đã được xử lý.');
    delete matches[target];return side?'Đã từ chối lời mời.':'Đã hủy lời mời.';
  }
  if(action==='lakeLeave'){
    check(match.roomOpen||match.status==='play','Phòng đã đóng.');
    check(source===match.status,'Trạng thái phòng đã đổi. Hãy xem lại trước khi rời.');
    if(match.status==='play')finish(room,match,other(side),'quit',time);
    match.roomOpen=false;
    delete match.proposal;
    return 'Đã rời phòng.';
  }
  if(action==='lakePropose'){
    check(match.roomOpen&&!match.proposal,'Phòng đã đóng hoặc đang chờ xác nhận.');
    check(Object.hasOwn(lakeGames,item)&&lakeStakes.includes(amount),'Trò chơi hoặc mức cược không hợp lệ.');
    check(room.farms[id].coins>=amount,'Bạn chưa đủ xu để đặt cược.');
    match.proposal={id:input.requestId,by:side,game:item,stake:amount};
    return 'Đã đề xuất ván mới.';
  }
  if(action==='lakeCancelRound'){
    check(match.roomOpen&&match.proposal&&match.proposal.id===item,'Đề xuất đã thay đổi.');
    delete match.proposal;
    return 'Đã bỏ đề xuất ván mới.';
  }
  if(action==='lakeAccept'||action==='lakeReady'){
    const first=action==='lakeAccept';
    if(first){
      check(match.status==='invite'&&side===1,'Lời mời đã được xử lý hoặc không gửi tới bạn.');
      check(nearLake,'Hãy ra Ao làng để nhận lời.');
      check(match.players.every(player=>!active(player)),'Một người đang ở trong phòng chơi khác.');
    }else check(match.roomOpen&&match.status==='done'&&match.proposal&&match.proposal.id===item&&match.proposal.by!==side,'Đề xuất ván mới đã thay đổi.');
    const {game,stake}=first?match:match.proposal;
    const cost=stakeCost(game);
    const healths=match.players.map(player=>{
      const farm=room.farms[player], health=wellnessAt(farm,time);
      check(farm.coins>=stake,'Một người đã không còn đủ xu cược.');
      check(!workBlock(health,cost,time),'Một người chưa đủ thể lực hoặc đang nghỉ.');
      return health;
    });
    match.players.forEach((player,index)=>{
      const farm=room.farms[player];
      farm.coins-=stake;
      farm.wellness=spendWork(healths[index],cost);
    });
    match.status='play';
    match.roomOpen=true;
    match.game=game;
    match.stake=stake;
    match.board=opening(game,random);
    match.turn=random(2);
    match.deadline=time+lakeTurnSeconds;
    match.move=(match.move??-1)+1;
    for(const key of ['proposal','summary','winner','reason','fee','finishedAt'])delete match[key];
    for(const pending of Object.values(matches)){
      if(pending.status==='invite'&&pending.players.some(player=>match.players.includes(player)))delete matches[pending.id];
    }
    return 'Đã bắt đầu trận '+lakeGames[match.game].name+'.';
  }
  check(match.status==='play','Trận đã kết thúc.');
  if(action==='lakeForfeit'){
    finish(room,match,other(side),'quit',time);return 'Đã bỏ trận.';
  }
  check(match.turn===side&&input.move===match.move,'Lượt chơi đã thay đổi. Hãy xem bàn mới nhất.');
  const {board,game}=match;
  let result;
  if(game==='caro')result=caroMove(board,side,index,check);
  else if(game==='quan')result=quanMove(board,side,index,Number(source),check);
  else if(game==='bau')result=bauMove(board,side,index,random,check);
  else result=cardMove(board,side,item,check);
  if(result!==undefined){
    match.summary=game==='bau'?{rounds:board.rounds,scores:board.scores}:game==='quan'?{scores:board.scores}:null;
    finish(room,match,result,'played',time);
    return 'Đã kết thúc trận.';
  }
  match.turn=other(side);
  match.deadline=time+lakeTurnSeconds;
  match.move++;
  return 'Đã gửi lượt chơi.';
}
