import {bauFaces,lakeGames,lakeStakes} from './lake-games.mjs';
import {ageCharacterAtlases,avatarOf} from './avatar-models.mjs';

const matchButton=(btn,label,command,id,kind='subtle',disabled=false)=>btn(label,'data-lake-game="'+command+'" data-match="'+id+'"',kind,disabled);
const timer=match=>'<span class="care-note">'+(match.status==='invite'?'Lời mời còn':'Lượt còn')+' <b data-until="'+match.deadline+'"></b></span>';
const stake=match=>match.stake+' xu/người';
const cardName=card=>['3','4','5','6','7','8','9','10','J','Q','K','A','2'][Math.floor(card/4)]+['♠','♣','♦','♥'][card%4];
const reasons={timeout:'Hết giờ lượt',quit:'Bỏ trận',left:'Rời làng'};
const faces=['🍈','🦀','🦐','🐟','🐓','🦌'];
const face=(index)=>'<span class="lake-face" aria-hidden="true">'+faces[index]+'</span><span>'+bauFaces[index]+'</span>';
function playingCard(card){
  const value=cardName(card);
  return '<span class="lake-playing-card" data-red="'+(card%4>=2)+'" aria-label="'+value+'"><b>'+value.slice(0,-1)+'</b><span>'+value.slice(-1)+'</span></span>';
}
function seats(match,me,escape){
  const seat=(name,avatar,side,count)=>{
    const key=avatarOf(avatar), atlas=ageCharacterAtlases[key];
    return '<div class="lake-seat" data-turn="'+(match.turn===side)+'"><span class="avatar-portrait" data-avatar="'+key+'"'+
      (atlas?' style="background-image:url('+atlas.base+');background-size:576px 256px"':'')+' aria-hidden="true"></span>'+
      '<div><strong>'+escape(name)+'</strong><small>'+count+'</small></div></div>';
  };
  const board=match.board;
  const counts=match.game==='cards'?[board.hand.length+' lá',board.remaining+' lá']:[board.scores[match.side]+' điểm',board.scores[1-match.side]+' điểm'];
  return '<div class="lake-seats">'+seat(me.name,me.avatar,match.side,counts[0])+seat(match.name,match.avatar,1-match.side,counts[1])+'</div>';
}

export const incomingLakeGames=state=>(state?.lakeGames??[]).filter(match=>match.status==='invite'&&match.side===1);

export function lakeLobby({online,state,btn,escape,page}){
  if(!online)return '<p class="care-note">Vào làng online để mời bạn chơi.</p>'+btn('Vào làng','data-room','primary');
  const all=state.lakeGames??[];
  const current=all.filter(match=>match.roomOpen||match.status!=='done');
  const recent=all.find(match=>match.status==='done'&&!match.roomOpen);
  const count=Math.max(1,Math.ceil(current.length/4));
  const index=Math.min(page,count-1);
  const cards=current.slice(index*4,index*4+4).map(match=>
    '<article class="lake-card"><div class="row"><h3>'+lakeGames[match.game].name+'</h3>'+(match.status==='invite'?timer(match):'')+'</div>'+
    '<p>'+escape(match.name)+(match.status==='done'?' · Giữa hai ván':' · '+stake(match))+'</p><div class="actions">'+(match.roomOpen||match.status==='play'
      ?matchButton(btn,'Vào phòng','open',match.id,'primary')
      :match.side===1?matchButton(btn,'Xem lời mời','offer',match.id,'primary')+matchButton(btn,'Từ chối','decline',match.id)
        :'<span class="care-state">Chờ nhận lời</span>'+matchButton(btn,'Hủy lời mời','decline',match.id))+'</div></article>').join('');
  return '<div class="row lake-section-heading"><h3>Trò chơi</h3>'+btn('Mời chơi','data-lake-game="invite"','primary',!state.neighbors.length||current.some(match=>match.roomOpen||match.status==='play'||match.side===0))+'</div>'+
    '<p class="care-note">Caro · Ô ăn quan · Bầu cua · Tiến lên miền Nam</p>'+cards+
    (count>1?'<div class="actions">'+btn('‹','data-lake-game-page="'+(index-1)+'" aria-label="Trang trước"','subtle',index===0)+'<span>'+(index+1)+' / '+count+'</span>'+btn('›','data-lake-game-page="'+(index+1)+'" aria-label="Trang sau"','subtle',index===count-1)+'</div>':'')+
    (!state.neighbors.length?'<p class="care-note">Cần ít nhất một thành viên khác trong làng.</p>':'')+
    (recent?matchButton(btn,'Kết quả trận gần nhất','open',recent.id):'');
}

function roundFields(coins,game,stake){
  return '<label>Trò chơi<select name="item">'+Object.entries(lakeGames).map(([id,option])=>'<option value="'+id+'"'+(game===id?' selected':'')+'>'+option.name+' · '+option.stamina+' thể lực</option>').join('')+'</select></label>'+
    '<label>Cược mỗi người<select name="amount">'+lakeStakes.map(amount=>'<option value="'+amount+'"'+(amount>coins?' disabled':'')+(stake===amount?' selected':'')+'>'+amount+' xu</option>').join('')+'</select></label>';
}

export function inviteForm(state,escape){
  return '<form data-form="lakeInvite"><label>Thành viên<select name="target" required>'+
    state.neighbors.map(person=>'<option value="'+person.id+'">'+escape(person.name)+'</option>').join('')+'</select></label>'+
    roundFields(state.me.coins)+
    '<p class="care-note">Khi cả hai đồng ý, thể lực và xu cược được trừ. Quỹ làng nhận 10% tổng cược. Người thắng nhận phần còn lại, hòa thì chia đều.</p>'+
    '<button class="btn primary" type="submit">Xác nhận gửi lời mời</button></form><p id="dialog-error" role="status"></p>';
}

function roundSettings(match,btn,me){
  const {id,proposal,status,game,stake}=match;
  const playing=status==='play';
  const title='<h3>Ván tiếp theo</h3>';
  if(proposal){
    const mine=proposal.by===match.side;
    const summary='<p><strong>'+lakeGames[proposal.game].name+'</strong> · '+proposal.stake+' xu và '+lakeGames[proposal.game].stamina+' thể lực/người</p>';
    const confirmation=playing?'<span class="care-state">Chờ ván đang chơi kết thúc</span>':
      mine?'<span class="care-state">Đang chờ xác nhận</span>':matchButton(btn,'Xác nhận chơi tiếp','ready',id,'primary');
    return '<section class="lake-round-settings">'+title+summary+'<div class="actions">'+confirmation+
      matchButton(btn,mine?'Hủy đề xuất':'Từ chối','cancelRound',id)+'</div></section>';
  }
  return '<section class="lake-round-settings">'+title+'<form data-form="lakePropose" data-match="'+id+'" data-playing="'+playing+
    '" data-current-game="'+game+'" data-current-stake="'+stake+'"><div class="lake-round-fields">'+roundFields(me.coins,game,stake)+'</div>'+
    '<button class="btn primary" type="submit"'+(me.coins<stake?' disabled':'')+'>'+(playing?'Đề xuất ván sau':'Chơi tiếp')+'</button></form></section>';
}

export function lakeOffer(match,btn,escape){
  return '<p><strong>'+escape(match.name)+'</strong> mời bạn chơi '+lakeGames[match.game].name+'.</p>'+timer(match)+
    '<p>Mỗi người dùng <b>'+lakeGames[match.game].stamina+' thể lực</b> và cược <b>'+match.stake+' xu</b>. Quỹ làng nhận <b>'+match.stake/5+' xu</b>.</p>'+
    '<div class="actions">'+matchButton(btn,'Chấp nhận','accept',match.id,'primary')+matchButton(btn,'Từ chối','decline',match.id)+'</div><p id="dialog-error" role="status"></p>';
}

function gameBoard(match,btn){
  const {game,board,side,turn,id}=match, waiting=side!==turn;
  const move=(label,index,blocked=false,attrs='')=>btn(label,'data-lake-game="move" data-match="'+id+'" data-index="'+index+'" '+attrs,'subtle',waiting||blocked);
  if(game==='caro'){
    const first=Array.from({length:169},(_,index)=>index).find(index=>board.cells[index]===undefined);
    const grid=Array.from({length:169},(_,index)=>{
      const value=board.cells[index], mark=value===undefined?'':value===0?'X':'O';
      return move(mark,index,!!mark,'data-mark="'+mark+'" tabindex="'+(index===first?0:-1)+'" aria-label="Hàng '+(Math.floor(index/13)+1)+', cột '+(index%13+1)+(mark?', '+mark:'')+'"');
    }).join('');
    return '<div class="lake-caro" role="group" aria-label="Bàn cờ Caro">'+grid+'</div>';
  }
  if(game==='quan'){
    const row=indices=>indices.map(index=>{
      const own=(index<6&&side===0)||(index>6&&side===1);
      return btn(String(board.pits[index]),'data-lake-game="pit" data-match="'+id+'" data-index="'+index+'" aria-label="Ô '+index+', '+board.pits[index]+' dân"','subtle',waiting||!own||!board.pits[index]);
    }).join('');
    return '<p>Điểm bạn <b>'+board.scores[side]+'</b> · Đối thủ <b>'+board.scores[1-side]+'</b></p>'+
      '<div class="lake-quan"><div>Quan <b>'+(board.officers[0]?'●':'○')+'</b> · '+board.pits[0]+' dân</div><div>'+row([1,2,3,4,5])+'</div><div>'+row([11,10,9,8,7])+'</div><div>Quan <b>'+(board.officers[1]?'●':'○')+'</b> · '+board.pits[6]+' dân</div></div>';
  }
  if(game==='bau'){
    const last=board.rounds.at(-1);
    return '<div class="lake-felt"><div class="row"><strong>Ván '+(board.rounds.length+1)+'/3</strong><span>'+(last?'Xúc xắc ván trước':'Chọn một mặt')+'</span></div>'+
      (last?'<div class="lake-dice">'+last.dice.map(index=>'<span>'+face(index)+'</span>').join('')+'</div>':'')+
      '<div class="lake-bau">'+bauFaces.map((label,index)=>move(face(index),index,board.picked!==null,'data-picked="'+(board.picked===index)+'"')).join('')+'</div></div>';
  }
  return '<div class="lake-felt"><strong>Trên bàn</strong><div class="lake-pile">'+(board.pile?.map(playingCard).join('')??'<span>Mở vòng mới</span>')+'</div></div>'+
    '<form data-form="lakeCards" data-match="'+id+'"><fieldset class="lake-hand"><legend>Bài của bạn</legend>'+board.hand.map(card=>
      '<label><input type="checkbox" name="card" aria-label="'+cardName(card)+'" value="'+card+'"'+(waiting?' disabled':'')+'>'+playingCard(card)+'</label>').join('')+'</fieldset>'+
    '<div class="actions"><button class="btn primary" type="submit"'+(waiting?' disabled':'')+'>Đánh bài</button>'+
    matchButton(btn,'Bỏ lượt','pass',id,'subtle',waiting||!board.pile)+'</div></form>';
}

export function lakeMatchBody(match,btn,escape,me){
  const leave='<div class="actions">'+matchButton(btn,'Rời phòng','confirmLeave',match.id)+'</div>';
  const error='<p id="dialog-error" role="status"></p>';
  const settings=match.roomOpen?roundSettings(match,btn,me):'';
  if(match.status==='done'){
    const result=match.winner===null?'Hòa':match.winner===match.side?'Bạn thắng':'Bạn thua';
    const award=match.winner===null?(match.stake*2-match.fee)/2:match.winner===match.side?match.stake*2-match.fee:0;
    const dice=match.summary?.rounds?.map(round=>round.dice.map(face=>bauFaces[face]).join(' · ')).join(' / ');
    return '<p><strong>'+result+'</strong>'+ (reasons[match.reason]?' · '+reasons[match.reason]:'')+'</p>'+
      (match.summary?.scores?'<p>Điểm '+match.summary.scores[match.side]+' – '+match.summary.scores[1-match.side]+'</p>':'')+
      (dice?'<p>Xúc xắc: '+dice+'</p>':'')+'<p>Nhận <b>'+award+' xu</b> · Góp quỹ làng <b>'+match.fee+' xu</b></p>'+
      (match.roomOpen?settings+leave+error:'');
  }
  const visual=['cards','bau'].includes(match.game);
  const turn=match.turn===match.side?'Đến lượt bạn':'Đang chờ đối thủ';
  const header='<div class="row">'+(visual?'<strong role="status">'+turn+'</strong>':'<span>'+escape(match.name)+'</span>')+timer(match)+'</div>'+
    (visual?'':'<p role="status">'+turn+'</p>')+'<p data-lake-connection role="status" hidden></p>';
  if(match.game==='caro')return '<div class="lake-caro-layout">'+gameBoard(match,btn)+'<div class="lake-caro-info">'+header+
    '<p class="care-note">Bạn cầm '+(match.side===0?'X':'O')+'.</p>'+leave+'</div></div>'+settings+error;
  if(visual)return '<div class="lake-table-layout"><div class="lake-table-info">'+header+seats(match,me,escape)+leave+
    '</div><div class="lake-table-board">'+gameBoard(match,btn)+'</div></div>'+settings+error;
  return header+gameBoard(match,btn)+settings+leave+error;
}
