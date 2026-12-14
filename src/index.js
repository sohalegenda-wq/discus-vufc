const PAGE_SIZE = 5;
const WELCOME = "Добро пожаловать в Виртуальную лигу бойцов!\n\nЗдесь ты можешь покупать виртуальных бойцов UFC за Telegram Stars и собирать свою коллекцию.\n\nВажно: возврат звёзд за купленных бойцов не принимается. Покупка окончательная.\n\nВыбери действие в меню ниже.";
const MENU = { keyboard: [[{text:"Каталог"},{text:"Моя коллекция"}],[{text:"Помощь"}]], resize_keyboard:true };

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "GET" && url.pathname === "/") return new Response("VUFC Fighters Shop is running.");
    if (request.method !== "POST" || url.pathname !== "/webhook/" + (env.WEBHOOK_SECRET || "")) return new Response("Not found", {status:404});
    const secret = request.headers.get("X-Telegram-Bot-Api-Secret-Token") || "";
    if (!constantTimeEqual(secret, env.WEBHOOK_SECRET || "")) return new Response("Unauthorized", {status:401});
    let update;
    try { update = await request.json(); } catch { return new Response("Bad request", {status:400}); }
    try { await handleUpdate(update, env); }
    catch (error) { console.error(JSON.stringify({event:"update_failed", message:String(error)})); return new Response("Internal error", {status:500}); }
    return new Response("OK");
  }
};

function constantTimeEqual(a,b) {
  if (!a || !b || a.length !== b.length) return false;
  let n = 0;
  for (let i=0;i<a.length;i++) n |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return n === 0;
}
async function tg(env, method, body) {
  const r = await fetch("https://api.telegram.org/bot" + env.BOT_TOKEN + "/" + method, {
    method:"POST", headers:{"content-type":"application/json"}, body:JSON.stringify(body)
  });
  const d = await r.json();
  if (!d.ok) throw new Error("Telegram " + method + ": " + (d.description || "failed"));
  return d.result;
}
async function send(env, chat, text, markup) {
  return tg(env,"sendMessage",{chat_id:chat,text:text,...(markup ? {reply_markup:markup} : {})});
}
async function callbackAnswer(env,id,text) {
  return tg(env,"answerCallbackQuery",{callback_query_id:id,text:text || ""});
}
function admin(user,env) { return String(user && user.id) === String(env.ADMIN_ID); }

async function handleUpdate(u,env) {
  if (u.pre_checkout_query) return preCheckout(u.pre_checkout_query,env);
  if (u.message && u.message.successful_payment) return successfulPayment(u.message,env);
  if (u.message && u.message.text) return messageHandler(u.message,env);
  if (u.callback_query) return callbackHandler(u.callback_query,env);
}
async function messageHandler(m,env) {
  const user=m.from, chat=m.chat.id, text=m.text.trim();
  if (text.startsWith("/start")) return send(env,chat,WELCOME,MENU);
  if (text==="/catalog" || text==="Каталог") return catalog(env,chat,user.id,0);
  if (text==="/my" || text==="Моя коллекция") return collection(env,chat,user.id,0);
  if (text==="/admin") return admin(user,env) ? adminMenu(env,chat) : send(env,chat,"Нет доступа.");
  if (text==="/stats") return admin(user,env) ? stats(env,chat) : send(env,chat,"Нет доступа.");
  if (text==="/terms") return send(env,chat,"Условия покупки VUFC Fighters Shop\\n\\nОплата виртуальных бойцов проходит в Telegram Stars. После успешной оплаты боец добавляется в коллекцию покупателя. Перед оплатой проверь имя бойца и стоимость. Возврат не предусмотрен условиями магазина, кроме случаев, когда возврат обязателен по правилам платформы или применимому законодательству.");
  if (text==="/paysupport") return send(env,chat,"Вопрос по оплате? Обратись к владельцу магазина.",{inline_keyboard:[[{text:"Связаться с владельцем",url:"tg://user?id="+env.ADMIN_ID}]]});
  if (text==="Помощь" || text==="/help") return send(env,chat,"Каталог — доступные бойцы.\nМоя коллекция — купленные бойцы.\nОплата проходит в Telegram Stars.");
  const state=await env.DB.prepare("SELECT state,data FROM user_states WHERE user_id=?").bind(user.id).first();
  if (state && admin(user,env)) return adminInput(m,state,env);
}
function pageRow(prefix,page,pages) {
  const row=[];
  if (page>0) row.push({text:"⬅️",callback_data:prefix+":"+(page-1)});
  row.push({text:(page+1)+"/"+pages,callback_data:"noop"});
  if (page+1<pages) row.push({text:"➡️",callback_data:prefix+":"+(page+1)});
  return row;
}
async function catalog(env,chat,userId,page) {
  const total=await env.DB.prepare("SELECT COUNT(*) n FROM fighters WHERE active=1").first();
  const count=total.n||0, pages=Math.max(1,Math.ceil(count/PAGE_SIZE)), p=Math.max(0,Math.min(page,pages-1));
  if (!count) return send(env,chat,"Каталог пока пуст.");
  const rows=await env.DB.prepare("SELECT f.id,f.flag,f.name,f.price,EXISTS(SELECT 1 FROM purchases p WHERE p.user_id=? AND p.fighter_id=f.id) owned FROM fighters f WHERE f.active=1 ORDER BY f.id LIMIT ? OFFSET ?").bind(userId,PAGE_SIZE,p*PAGE_SIZE).all();
  const lines=[], keys=[];
  for (const f of rows.results) {
    lines.push(f.flag+" — "+f.name+" — "+f.price+" 🌟"+(f.owned ? " · Уже куплен" : ""));
    keys.push([{text:f.owned ? f.name+" · Куплен" : "Купить · "+f.name,callback_data:f.owned ? "noop" : "buy:"+f.id}]);
  }
  keys.push(pageRow("cat",p,pages));
  return send(env,chat,lines.join("\n")+"\n\nСтр. "+(p+1)+"/"+pages,{inline_keyboard:keys});
}
async function collection(env,chat,userId,page) {
  const total=await env.DB.prepare("SELECT COUNT(*) n,COALESCE(SUM(amount),0) spent FROM purchases WHERE user_id=?").bind(userId).first();
  const count=total.n||0,pages=Math.max(1,Math.ceil(count/PAGE_SIZE)),p=Math.max(0,Math.min(page,pages-1));
  const rows=await env.DB.prepare("SELECT fighter_flag,fighter_name,amount FROM purchases WHERE user_id=? ORDER BY id DESC LIMIT ? OFFSET ?").bind(userId,PAGE_SIZE,p*PAGE_SIZE).all();
  const lines=rows.results.map(f=>f.fighter_flag+" — "+f.fighter_name+" — "+f.amount+" 🌟");
  const text=(count ? lines.join("\n")+"\n\nСтр. "+(p+1)+"/"+pages : "Коллекция пока пуста.")+"\n\nВсего потрачено: "+total.spent+" 🌟";
  return send(env,chat,text,count ? {inline_keyboard:[pageRow("my",p,pages)]} : undefined);
}
async function adminMenu(env,chat) {
  return send(env,chat,"Админ-панель",{inline_keyboard:[
    [{text:"Добавить бойца",callback_data:"adm:add"}],
    [{text:"Изменить цену",callback_data:"adm:price"}],
    [{text:"Удалить бойца",callback_data:"adm:delete"}],
    [{text:"Список бойцов",callback_data:"adm:list:0"}],
    [{text:"Статистика",callback_data:"adm:stats"}]
  ]});
}
async function adminList(env,chat,page) {
  const t=await env.DB.prepare("SELECT COUNT(*) n FROM fighters WHERE active=1").first();
  const count=t.n||0,pages=Math.max(1,Math.ceil(count/PAGE_SIZE)),p=Math.max(0,Math.min(page,pages-1));
  const rows=await env.DB.prepare("SELECT id,flag,name,price FROM fighters WHERE active=1 ORDER BY id LIMIT ? OFFSET ?").bind(PAGE_SIZE,p*PAGE_SIZE).all();
  const keys=rows.results.map(f=>[{text:f.flag+" "+f.name+" · "+f.price+" 🌟",callback_data:"adm:select:"+f.id}]);
  keys.push(pageRow("adm:list",p,pages));
  const text=rows.results.map(f=>f.flag+" — "+f.name+" — "+f.price+" 🌟").join("\n") || "Список пуст.";
  return send(env,chat,text+"\n\nСтр. "+(p+1)+"/"+pages,{inline_keyboard:keys});
}
async function stats(env,chat) {
  const t=await env.DB.prepare("SELECT COUNT(*) sales,COALESCE(SUM(amount),0) revenue FROM purchases").first();
  const top=await env.DB.prepare("SELECT fighter_name,COUNT(*) sales FROM purchases GROUP BY fighter_id,fighter_name ORDER BY sales DESC,fighter_name LIMIT 5").all();
  const list=top.results.map((f,i)=>(i+1)+". "+f.fighter_name+" — "+f.sales).join("\n") || "Пока нет продаж.";
  return send(env,chat,"Продажи: "+t.sales+"\nВыручка: "+t.revenue+" 🌟\n\nТоп-5:\n"+list);
}
async function callbackHandler(q,env) {
  const user=q.from,chat=q.message && q.message.chat.id,data=q.data||"";
  await callbackAnswer(env,q.id);
  if (data==="noop") return;
  if (data.startsWith("cat:")) return catalog(env,chat,user.id,Number(data.split(":")[1])||0);
  if (data.startsWith("my:")) return collection(env,chat,user.id,Number(data.split(":")[1])||0);
  if (data.startsWith("buy:")) return invoice(env,chat,user,Number(data.split(":")[1]));
  if (!admin(user,env)) return send(env,chat,"Нет доступа.");
  if (data==="adm:add") { await setState(env,user.id,"add_flag",{}); return send(env,chat,"Отправь флаг страны, например 🇺🇸."); }
  if (data==="adm:price") return chooseFighter(env,chat,"price");
  if (data==="adm:delete") return chooseFighter(env,chat,"delete");
  if (data.startsWith("adm:list:")) return adminList(env,chat,Number(data.split(":")[2])||0);
  if (data==="adm:stats") return stats(env,chat);
  if (data.startsWith("adm:select:")) {
    const id=Number(data.split(":")[2]);
    const f=await env.DB.prepare("SELECT id,name FROM fighters WHERE id=? AND active=1").bind(id).first();
    if (!f) return send(env,chat,"Боец не найден.");
    return send(env,chat,"Выбран: "+f.name,{inline_keyboard:[
      [{text:"Изменить цену",callback_data:"adm:edit:"+id}],
      [{text:"Удалить",callback_data:"adm:remove:"+id}]
    ]});
  }
  if (data.startsWith("adm:edit:")) {
    await setState(env,user.id,"edit_price",{fighterId:Number(data.split(":")[2])});
    return send(env,chat,"Введи новую цену целым числом от 1.");
  }
  if (data.startsWith("adm:remove:")) {
    await env.DB.prepare("UPDATE fighters SET active=0 WHERE id=?").bind(Number(data.split(":")[2])).run();
    await clearState(env,user.id);
    return send(env,chat,"Боец удалён из каталога. История покупок сохранена.");
  }
  if (data.startsWith("choose:")) {
    const parts=data.split(":"),mode=parts[1],id=Number(parts[2]);
    const f=await env.DB.prepare("SELECT id,name FROM fighters WHERE id=? AND active=1").bind(id).first();
    if (!f) return send(env,chat,"Боец не найден.");
    if (mode==="price") {
      await setState(env,user.id,"edit_price",{fighterId:id});
      return send(env,chat,"Новая цена для "+f.name+":");
    }
    return send(env,chat,"Удалить "+f.name+" из каталога?",{inline_keyboard:[[{text:"Удалить",callback_data:"adm:remove:"+id}]]});
  }
}
async function chooseFighter(env,chat,mode) {
  const rows=await env.DB.prepare("SELECT id,flag,name FROM fighters WHERE active=1 ORDER BY name").all();
  if (!rows.results.length) return send(env,chat,"Каталог пуст.");
  return send(env,chat,"Выбери бойца:",{inline_keyboard:rows.results.map(f=>[{text:f.flag+" "+f.name,callback_data:"choose:"+mode+":"+f.id}])});
}
async function setState(env,id,state,data) {
  return env.DB.prepare("INSERT INTO user_states(user_id,state,data) VALUES(?,?,?) ON CONFLICT(user_id) DO UPDATE SET state=excluded.state,data=excluded.data,updated_at=CURRENT_TIMESTAMP").bind(id,state,JSON.stringify(data)).run();
}
async function clearState(env,id) { return env.DB.prepare("DELETE FROM user_states WHERE user_id=?").bind(id).run(); }
async function adminInput(m,state,env) {
  const id=m.from.id,chat=m.chat.id,value=m.text.trim();
  let data={}; try { data=JSON.parse(state.data||"{}"); } catch {}
  if (state.state==="add_flag") {
    if (!value || [...value].length>8) return send(env,chat,"Отправь корректный флаг.");
    data.flag=value; await setState(env,id,"add_name",data); return send(env,chat,"Введи имя бойца.");
  }
  if (state.state==="add_name") {
    if (value.length<2 || value.length>80) return send(env,chat,"Имя должно быть от 2 до 80 символов.");
    data.name=value; await setState(env,id,"add_price",data); return send(env,chat,"Введи цену в Stars, целое число от 1.");
  }
  if (state.state==="add_price" || state.state==="edit_price") {
    const price=Number(value);
    if (!Number.isSafeInteger(price) || price<1 || price>1000000) return send(env,chat,"Цена должна быть целым числом от 1 до 1 000 000.");
    if (state.state==="add_price") {
      await env.DB.prepare("INSERT INTO fighters(flag,name,price,active) VALUES(?,?,?,1)").bind(data.flag,data.name,price).run();
      await clearState(env,id);
      return send(env,chat,"Добавлен: "+data.flag+" — "+data.name+" — "+price+" 🌟");
    }
    await env.DB.prepare("UPDATE fighters SET price=? WHERE id=? AND active=1").bind(price,data.fighterId).run();
    await clearState(env,id);
    return send(env,chat,"Цена обновлена.");
  }
  return send(env,chat,"Действие не распознано. Открой /admin.");
}
async function invoice(env,chat,user,fighterId) {
  const f=await env.DB.prepare("SELECT id,flag,name,price FROM fighters WHERE id=? AND active=1").bind(fighterId).first();
  if (!f) return send(env,chat,"Этот боец больше недоступен.");
  const owned=await env.DB.prepare("SELECT 1 FROM purchases WHERE user_id=? AND fighter_id=?").bind(user.id,f.id).first();
  if (owned) return send(env,chat,"Этот боец уже есть в твоей коллекции.");
  const payload="fighter:"+f.id+":"+user.id+":"+crypto.randomUUID();
  return tg(env,"sendInvoice",{chat_id:chat,title:f.name.slice(0,32),description:"Виртуальный боец "+f.name+". Покупка окончательная.",payload,currency:"XTR",prices:[{label:f.name,amount:f.price}]});
}
async function preCheckout(q,env) {
  const p=String(q.invoice_payload).split(":"),fighterId=Number(p[1]),buyerId=Number(p[2]);
  if (p.length!==4 || p[0]!=="fighter" || buyerId!==q.from.id || q.currency!=="XTR" || !Number.isSafeInteger(fighterId)) {
    return tg(env,"answerPreCheckoutQuery",{pre_checkout_query_id:q.id,ok:false,error_message:"Некорректный счёт. Открой каталог и попробуй снова."});
  }
  const f=await env.DB.prepare("SELECT id,price FROM fighters WHERE id=? AND active=1").bind(fighterId).first();
  const owned=await env.DB.prepare("SELECT 1 FROM purchases WHERE user_id=? AND fighter_id=?").bind(q.from.id,fighterId).first();
  const valid=p.length===4 && p[0]==="fighter" && buyerId===q.from.id && q.currency==="XTR" && f && f.price===q.total_amount && !owned;
  return tg(env,"answerPreCheckoutQuery",{pre_checkout_query_id:q.id,ok:Boolean(valid),...(!valid ? {error_message:"Боец уже недоступен или уже куплен. Открой каталог и попробуй снова."} : {})});
}
async function successfulPayment(m,env) {
  const pay=m.successful_payment,user=m.from,p=String(pay.invoice_payload).split(":");
  const fighterId=Number(p[1]);
  if (p.length!==4 || p[0]!=="fighter" || Number(p[2])!==user.id || pay.currency!=="XTR") {
    console.error(JSON.stringify({event:"invalid_payment_payload",userId:user.id})); return;
  }
  const f=await env.DB.prepare("SELECT id,flag,name FROM fighters WHERE id=?").bind(fighterId).first();
  if (!f) return;
  const result=await env.DB.prepare("INSERT OR IGNORE INTO purchases(user_id,username,first_name,fighter_id,fighter_flag,fighter_name,amount,currency,charge_id) VALUES(?,?,?,?,?,?,?,?,?)")
    .bind(user.id,user.username||null,user.first_name||"",f.id,f.flag,f.name,pay.total_amount,pay.currency,pay.telegram_payment_charge_id).run();
  if (!result.meta || result.meta.changes!==1) return;
  await send(env,m.chat.id,"Покупка прошла успешно!\n\n"+f.flag+" — "+f.name+"\nСписано: "+pay.total_amount+" 🌟\n\nБоец добавлен в твою коллекцию.",MENU);
  const buyer=user.username ? "@"+user.username : user.first_name+" (ID "+user.id+")";
  await send(env,env.ADMIN_ID,"Новая покупка VUFC\n\nПокупатель: "+buyer+"\nБоец: "+f.flag+" — "+f.name+"\nСумма: "+pay.total_amount+" 🌟");
}