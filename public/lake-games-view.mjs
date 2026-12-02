import {bauFaces,lakeGames,lakeStakes,lakeTurnSeconds} from './lake-games.mjs';

const matchButton=(btn,label,command,id,kind='subtle',disabled=false)=>btn(label,'data-lake-game="'+command+'" data-match="'+id+'"',kind,disabled);
const timer=match=>'<span class="care-note">Còn <b data-until="'+match.deadline+'"></b></span>';
const stake=match=>match.stake+' xu/người';
const cardName=card=>['3','4','5','6','7','8','9','10','J','Q','K','A','2'][Math.floor(card/4)]+['♠','♣','♦','♥'][card%4];
const reasons={timeout:'Hết giờ lượt',quit:'Bỏ trận',left:'Rời làng'};

export const incomingLakeGames=state=>(state?.lakeGames??[]).filter(match=>match.status==='invite'&&match.side===1);

export function lakeLobby({online,state,btn,escape,page}){
  if(!online)return '<p class="care-note">Vào làng online để mời bạn chơi.</p>'+btn('Vào làng','data-room','primary');
  const all=state.lakeGames??[];
  const current=all.filter(match=>match.status!=='done');
  const recent=all.find(match=>match.status==='done');
  const count=Math.max(1,Math.ceil(current.length/4));
  const index=Math.min(page,count-1);
  const cards=current.slice(index*4,index*4+4).map(match=>
    '<article class="lake-card"><div class="row"><h3>'+lakeGames[match.game].name+'</h3>'+timer(match)+'</div>'+
    '<p>'+escape(match.name)+' · '+stake(match)+'</p><div class="actions">'+(match.status==='play'
      ?matchButton(btn,'Vào bàn','open',match.id,'primary')
      :match.side===1?matchButton(btn,'Xem lời mời','offer',match.id,'primary')+matchButton(btn,'Từ chối','decline',match.id)
        :'<span class="care-state">Chờ nhận lời</span>'+matchButton(btn,'Hủy lời mời','decline',match.id))+'</div></article>').join('');
  return '<div class="row lake-section-heading"><h3>Trò chơi</h3>'+btn('Mời chơi','data-lake-game="invite"','primary',!state.neighbors.length||current.some(match=>match.status==='play'||match.side===0))+'</div>'+
    '<p class="care-note">Caro · Ô ăn quan · Bầu cua · Tiến lên miền Nam</p>'+cards+
    (count>1?'<div class="actions">'+btn('‹','data-lake-game-page="'+(index-1)+'" aria-label="Trang trước"','subtle',index===0)+'<span>'+(index+1)+' / '+count+'</span>'+btn('›','data-lake-game-page="'+(index+1)+'" aria-label="Trang sau"','subtle',index===count-1)+'</div>':'')+
    (!state.neighbors.length?'<p class="care-note">Cần ít nhất một thành viên khác trong làng.</p>':'')+
    (recent?matchButton(btn,'Kết quả trận gần nhất','open',recent.id):'');
}

export function inviteForm(state,escape){
  return '<form data-form="lakeInvite"><label>Thành viên<select name="target" required>'+
    state.neighbors.map(person=>'<option value="'+person.id+'">'+escape(person.name)+'</option>').join('')+'</select></label>'+
    '<label>Trò chơi<select name="item">'+Object.entries(lakeGames).map(([id,game])=>'<option value="'+id+'">'+game.name+' · '+game.stamina+' thể lực</option>').join('')+'</select></label>'+
    '<label>Cược mỗi người<select name="amount">'+lakeStakes.map(amount=>'<option value="'+amount+'"'+(amount>state.me.coins?' disabled':'')+'>'+amount+' xu</option>').join('')+'</select></label>'+
    '<p class="care-note">Khi cả hai đồng ý, thể lực và xu cược được trừ. Quỹ làng nhận 10% tổng cược. Người thắng nhận phần còn lại, hòa thì chia đều.</p>'+
    '<button class="btn primary" type="submit">Xác nhận gửi lời mời</button></form><p id="dialog-error" role="status"></p>';
}

export function lakeOffer(match,btn,escape){
  return '<p><strong>'+escape(match.name)+'</strong> mời bạn chơi '+lakeGames[match.game].name+'.</p>'+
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
      '<div class="lake-quan"><div>Quan <b>'+(board.officers[0]?'●':'○')+'</b> · '+board.pits[0]+' dân</div><div>'+row([1,2,3,4,5])+'</div><div>'+row([11,10,9,8,7])+'</div><div>Quan <b>'+(board.officers[1]?'●':'○')+'</b> · '+board.pits[6]+' dân</div></div>'+
      '<p class="care-note">Chọn ô dân của bạn rồi chọn hướng rải. Hết hai quan thì cộng số dân còn lại vào điểm.</p>';
  }
  if(game==='bau'){
    const last=board.rounds.at(-1);
    return '<p>Ván '+(board.rounds.length+1)+'/3 · Điểm '+board.scores[side]+' – '+board.scores[1-side]+'</p>'+
      (last?'<p>Kết quả ván trước <b>'+last.dice.map(face=>bauFaces[face]).join(' · ')+'</b></p>':'')+
      '<div class="lake-bau">'+bauFaces.map((label,index)=>move(label,index,board.picked!==null)).join('')+'</div>'+
      '<p class="care-note">Mỗi người chọn một mặt. Mỗi lần mặt đó xuất hiện trong ba viên xúc xắc được một điểm.</p>';
  }
  return '<p>Đối thủ còn <b>'+board.remaining+' lá</b> · Trên bàn <b>'+(board.pile?.map(cardName).join(' ')??'Mở vòng mới')+'</b></p>'+
    '<form data-form="lakeCards" data-match="'+id+'"><fieldset class="lake-hand"><legend>Bài của bạn</legend>'+board.hand.map(card=>
      '<label data-red="'+(card%4>=2)+'"><input type="checkbox" name="card" value="'+card+'"'+(waiting?' disabled':'')+'><span>'+cardName(card)+'</span></label>').join('')+'</fieldset>'+
    '<div class="actions"><button class="btn primary" type="submit"'+(waiting?' disabled':'')+'>Đánh bài</button>'+
    matchButton(btn,'Bỏ lượt','pass',id,'subtle',waiting||!board.pile)+'</div></form>'+
    '<details class="panel-fold"><summary>Luật bàn hai người</summary><p class="care-note">Mỗi người 13 lá. Chất tăng dần ♠ ♣ ♦ ♥. Đánh lẻ, bộ cùng số, sảnh hoặc đôi thông. Không ghép 2 vào sảnh. Tứ quý và ba đôi thông chặt 2 lẻ; bốn đôi thông chặt đôi 2. Ai hết bài trước thắng.</p></details>';
}

export function lakeMatchBody(match,btn,escape){
  if(match.status==='done'){
    const result=match.winner===null?'Hòa':match.winner===match.side?'Bạn thắng':'Bạn thua';
    const award=match.winner===null?(match.stake*2-match.fee)/2:match.winner===match.side?match.stake*2-match.fee:0;
    const dice=match.summary?.rounds?.map(round=>round.dice.map(face=>bauFaces[face]).join(' · ')).join(' / ');
    return '<p><strong>'+result+'</strong>'+ (reasons[match.reason]?' · '+reasons[match.reason]:'')+'</p>'+
      (match.summary?.scores?'<p>Điểm '+match.summary.scores[match.side]+' – '+match.summary.scores[1-match.side]+'</p>':'')+
      (dice?'<p>Xúc xắc: '+dice+'</p>':'')+'<p>Nhận <b>'+award+' xu</b> · Góp quỹ làng <b>'+match.fee+' xu</b></p>';
  }
  const header='<div class="row"><span>'+escape(match.name)+'</span>'+timer(match)+'</div><p role="status">'+(match.turn===match.side?'Đến lượt bạn':'Đang chờ đối thủ')+'</p><p data-lake-connection role="status" hidden></p>';
  const controls='<div class="actions">'+matchButton(btn,'Bỏ trận','confirmForfeit',match.id)+'</div>'+
    '<p class="care-note">Mỗi lượt '+lakeTurnSeconds+' giây. Có thể đóng bàn và quay lại trước khi hết lượt.</p><p id="dialog-error" role="status"></p>';
  if(match.game==='caro')return '<div class="lake-caro-layout">'+gameBoard(match,btn)+'<div class="lake-caro-info">'+header+
    '<p class="care-note">Bạn cầm '+(match.side===0?'X':'O')+'. Nối 5 quân theo hàng, cột hoặc đường chéo.</p>'+controls+'</div></div>';
  return header+gameBoard(match,btn)+controls;
}
