const express=require('express'),Database=require('better-sqlite3'),crypto=require('crypto'),path=require('path');
const db=new Database(path.join(__dirname,'threadline.db'));db.pragma('foreign_keys=ON');
const reviewsDb=new Database(path.join(__dirname,'reviews.db'));
reviewsDb.exec(`
CREATE TABLE IF NOT EXISTS reviews(
  id INTEGER PRIMARY KEY,
  product_id INT NOT NULL,
  user_id INT NOT NULL,
  user_name TEXT NOT NULL,
  user_email TEXT NOT NULL,
  product_name TEXT DEFAULT '',
  rating INT NOT NULL CHECK(rating BETWEEN 1 AND 5),
  comment TEXT DEFAULT '',
  created TEXT DEFAULT CURRENT_TIMESTAMP,
  updated TEXT DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(product_id,user_id)
);`);
const wishlistDb=new Database(path.join(__dirname,'wishlist.db'));
wishlistDb.exec(`
CREATE TABLE IF NOT EXISTS wishlist(
  id INTEGER PRIMARY KEY,
  user_id INT NOT NULL,
  user_name TEXT NOT NULL,
  user_email TEXT NOT NULL,
  product_id INT NOT NULL,
  product_name TEXT DEFAULT '',
  size TEXT DEFAULT '',
  colour TEXT DEFAULT '',
  created TEXT DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(user_id,product_id)
);`);
db.exec(`
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,email TEXT UNIQUE,name TEXT,hash TEXT,salt TEXT,is_admin INT DEFAULT 0,created TEXT DEFAULT CURRENT_TIMESTAMP,phone TEXT DEFAULT '',address TEXT DEFAULT '');
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,user_id INT);
CREATE TABLE IF NOT EXISTS products(id INTEGER PRIMARY KEY,name TEXT,gender TEXT,category TEXT,price REAL,image TEXT,fabric TEXT);
CREATE TABLE IF NOT EXISTS stock(product_id INT,size TEXT,colour TEXT,qty INT,PRIMARY KEY(product_id,size,colour));
CREATE TABLE IF NOT EXISTS cart(user_id INT,product_id INT,size TEXT,colour TEXT,qty INT,PRIMARY KEY(user_id,product_id,size,colour));
CREATE TABLE IF NOT EXISTS orders(id INTEGER PRIMARY KEY,user_id INT,total REAL,created TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS order_items(order_id INT,product_id INT,name TEXT,size TEXT,colour TEXT,qty INT,price REAL);`);
const userCols=db.prepare('PRAGMA table_info(users)').all().map(c=>c.name);
if(!userCols.includes('created')){db.exec('ALTER TABLE users ADD COLUMN created TEXT');db.exec("UPDATE users SET created=CURRENT_TIMESTAMP WHERE created IS NULL")}
if(!userCols.includes('phone'))db.exec("ALTER TABLE users ADD COLUMN phone TEXT DEFAULT ''");
if(!userCols.includes('address'))db.exec("ALTER TABLE users ADD COLUMN address TEXT DEFAULT ''");
const SIZES=['XS','S','M','L','XL','XXL'];
const COL={Blue:'#3b6ea8',Navy:'#1f2f55',Black:'#1c1c1c',White:'#f1efe9',Red:'#b83a3a',Green:'#4f7a52',Pink:'#e3a6b5',Beige:'#d8c3a5',Grey:'#8d9096',Yellow:'#e2b93b',Maroon:'#6d2432'};
const hash=(p,s)=>crypto.scryptSync(p,s,32).toString('hex');
function addUser(email,name,pw,admin=0){const s=crypto.randomBytes(8).toString('hex');return db.prepare('INSERT INTO users(email,name,hash,salt,is_admin) VALUES(?,?,?,?,?)').run(email.toLowerCase(),name,hash(pw,s),s,admin).lastInsertRowid}
function ensureAdmin(){
  const existing=db.prepare('SELECT id,is_admin FROM users WHERE email=?').get('admin@threadline.com');
  if(!existing)addUser('admin@threadline.com','Admin','admin123',1);
  else if(!existing.is_admin)db.prepare('UPDATE users SET is_admin=1 WHERE id=?').run(existing.id);
}
ensureAdmin();
const imgUrl=(c,n)=>`/img?c=${c}&t=${encodeURIComponent(n)}`;
function saveProduct(id,b){
  const cols=Object.keys(b.stock||{});
  if(!b.name||!b.gender||!b.category||!(Number(b.price)>0))throw new Error('Name, gender, category and price are required');
  if(cols.length<2)throw new Error('Add at least 2 colours');
  return db.transaction(()=>{
    const v=[b.name,b.gender,b.category,Number(b.price),b.image||imgUrl(cols[0],b.name),b.fabric||''];
    if(id)db.prepare('UPDATE products SET name=?,gender=?,category=?,price=?,image=?,fabric=? WHERE id=?').run(...v,id);
    else id=db.prepare('INSERT INTO products(name,gender,category,price,image,fabric) VALUES(?,?,?,?,?,?)').run(...v).lastInsertRowid;
    db.prepare('DELETE FROM stock WHERE product_id=?').run(id);
    const ins=db.prepare('INSERT INTO stock VALUES(?,?,?,?)');
    for(const c of cols)for(const s of SIZES)ins.run(id,s,c,Math.max(0,parseInt(b.stock[c][s])||0));
    return id})();
}
const PROD_IMGS={
  'Linen Camp Shirt':'/images/men-shirt.jpg',
  'Oxford Button-Down':'/images/men-oxford.jpg',
  'Checked Flannel Shirt':'/images/men-flannel.jpg',
  'Relaxed Poplin Shirt':'/images/women-shirt.jpg',
  'Striped Cotton Shirt':'/images/women-shirt-white.jpg',
  'Denim Work Shirt':'/images/men-denim-shirt.jpg',
  'Everyday Crew Tee':'/images/men-tee.jpg',
  'Heavy Cotton Pocket Tee':'/images/men-tee-olive.jpg',
  'Boxy Graphic Tee':'/images/women-tee-pink.jpg',
  'Ribbed Fitted Tee':'/images/women-tee-maroon.jpg',
  'Henley Tee':'/images/men-tee-charcoal.jpg',
  'Slim Fit Jeans':'/images/men-jeans.jpg',
  'Straight Leg Jeans':'/images/men-jeans-grey.jpg',
  'High-Rise Mom Jeans':'/images/women-jeans.jpg',
  'Wide Leg Jeans':'/images/women-jeans-beige.jpg',
  'Skinny Stretch Jeans':'/images/women-jeans-black.jpg',
  'Wrap Midi Dress':'/images/women-dress.jpg',
  'Tiered Cotton Sundress':'/images/women-dress-ochre.jpg',
  'Shirt Dress':'/images/women-dress-white.jpg',
  'Satin Slip Dress':'/images/women-dress-maroon.jpg',
  'Smocked Maxi Dress':'/images/women-dress-sage.jpg',
  'A-line Linen Dress':'/images/women-dress-crimson.jpg',
  'Chikankari Kurta':'/images/women-kurta-ivory.jpg',
  'Straight Cotton Kurta':'/images/men-kurta-navy.jpg',
  'Anarkali Kurta':'/images/women-kurta-emerald.jpg',
  'Printed Short Kurti':'/images/women-kurta-rose.jpg',
  'Nehru Collar Kurta':'/images/men-kurta-sand.jpg'
};
if(!db.prepare('SELECT COUNT(*) n FROM products').get().n){
  ensureAdmin();
  const L=`Linen Camp Shirt|Men|Shirts|1499|Linen|Blue,White,Beige
Oxford Button-Down|Men|Shirts|1799|Cotton|White,Blue,Navy
Checked Flannel Shirt|Men|Shirts|1699|Flannel|Red,Green
Relaxed Poplin Shirt|Women|Shirts|1599|Cotton poplin|White,Blue,Pink
Striped Cotton Shirt|Women|Shirts|1399|Cotton|Blue,White
Denim Work Shirt|Men|Shirts|1999|Denim|Blue,Black
Everyday Crew Tee|Men|T-shirts|599|Combed cotton|White,Black,Grey,Navy
Heavy Cotton Pocket Tee|Men|T-shirts|799|Heavy cotton|Green,Beige,Black
Boxy Graphic Tee|Women|T-shirts|899|Cotton jersey|White,Pink,Black
Ribbed Fitted Tee|Women|T-shirts|699|Ribbed cotton|Beige,Maroon,Blue
Henley Tee|Men|T-shirts|849|Slub cotton|Grey,Navy,Maroon
Slim Fit Jeans|Men|Jeans|1999|Stretch denim|Blue,Black
Straight Leg Jeans|Men|Jeans|2199|Denim|Blue,Grey
High-Rise Mom Jeans|Women|Jeans|2299|Denim|Blue,White,Black
Wide Leg Jeans|Women|Jeans|2399|Denim|Blue,Beige
Skinny Stretch Jeans|Women|Jeans|1899|Stretch denim|Black,Blue,Grey
Wrap Midi Dress|Women|Dresses|2499|Viscose|Blue,Red,Green
Tiered Cotton Sundress|Women|Dresses|1999|Cotton|Yellow,Pink,Blue
Shirt Dress|Women|Dresses|2199|Cotton poplin|Blue,White,Navy
Satin Slip Dress|Women|Dresses|2799|Satin|Maroon,Black,Blue
Smocked Maxi Dress|Women|Dresses|2399|Cotton voile|Green,Beige,Blue
A-line Linen Dress|Women|Dresses|2299|Linen|White,Blue,Red
Chikankari Kurta|Women|Kurtas|1899|Cotton|White,Pink,Blue
Straight Cotton Kurta|Men|Kurtas|1299|Cotton|Navy,White,Maroon
Anarkali Kurta|Women|Kurtas|2599|Georgette|Maroon,Green,Blue
Printed Short Kurti|Women|Kurtas|999|Rayon|Yellow,Blue,Pink
Nehru Collar Kurta|Men|Kurtas|1599|Linen blend|Beige,Blue,Black`;
  for(const l of L.split('\n')){const[n,g,c,p,f,cs]=l.split('|'),stock={};
    for(const col of cs.split(',')){stock[col]={};for(const s of SIZES)stock[col][s]=Math.random()<.1?0:2+Math.floor(Math.random()*10)}
    saveProduct(null,{name:n,gender:g,category:c,price:p,fabric:f,image:PROD_IMGS[n],stock})}
}else{
  const updImg=db.prepare("UPDATE products SET image=? WHERE name=? AND image LIKE '/img?%'");
  for(const[n,im]of Object.entries(PROD_IMGS))updImg.run(im,n);
}
function hydrate(ps){const st=db.prepare('SELECT size,colour,qty FROM stock WHERE product_id=? ORDER BY rowid');
  const revStats=new Map(reviewsDb.prepare('SELECT product_id,COUNT(*) review_count,ROUND(AVG(rating),1) review_avg FROM reviews GROUP BY product_id').all().map(r=>[r.product_id,r]));
  return ps.map(p=>{p.stock={};for(const s of st.all(p.id))(p.stock[s.colour]??={})[s.size]=s.qty;p.colours=Object.keys(p.stock);
    const rs=revStats.get(p.id);p.review_count=rs?rs.review_count:0;p.review_avg=rs?rs.review_avg:0;return p})}
function productReviewsPayload(pid){
  const list=reviewsDb.prepare('SELECT id,product_id,user_id,user_name,rating,comment,created,updated FROM reviews WHERE product_id=? ORDER BY updated DESC,id DESC').all(pid);
  const breakdown={5:0,4:0,3:0,2:0,1:0};
  let sum=0;for(const r of list){sum+=r.rating;breakdown[r.rating]=(breakdown[r.rating]||0)+1}
  return {avg:list.length?Math.round((sum/list.length)*10)/10:0,count:list.length,breakdown,reviews:list};
}
const app=express();app.use(express.json());app.use(express.static(path.join(__dirname,'public')));
app.get('/account',(q,r)=>r.sendFile(path.join(__dirname,'public','account.html')));
const wrap=f=>(q,r)=>{try{f(q,r)}catch(e){r.status(400).json({error:e.message})}};
const auth=(q,r,n)=>{const u=db.prepare('SELECT u.id,u.email,u.name,u.is_admin FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=?').get((q.headers.authorization||'').slice(7));
  if(!u)return r.status(401).json({error:'Please log in'});q.user=u;n()};
const admin=(q,r,n)=>auth(q,r,()=>q.user.is_admin?n():r.status(403).json({error:'Admins only'}));
const session=id=>{const t=crypto.randomBytes(24).toString('hex');db.prepare('INSERT INTO sessions VALUES(?,?)').run(t,id);return t};
const pub=u=>({id:u.id,email:u.email,name:u.name,is_admin:u.is_admin});

app.get('/img',(q,r)=>{const c=COL[q.query.c]||'#8d9096',t=String(q.query.t||'').replace(/[<>&"']/g,'');
  const dark=['Navy','Black','Maroon','Green','Blue','Red'].includes(q.query.c);
  r.type('svg').send(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 380"><rect width="300" height="380" fill="${c}"/><path d="M95 70l55-22 55 22 45 55-38 26-12-18v170H100V133l-12 18-38-26z" fill="${dark?'#fff':'#000'}" fill-opacity=".14"/><text x="150" y="345" font-family="Futura,Trebuchet MS,sans-serif" font-size="17" text-anchor="middle" fill="${dark?'#fff':'#222'}">${t}</text></svg>`)});
app.get('/api/meta',(q,r)=>r.json({sizes:SIZES,colours:COL,
  categories:db.prepare('SELECT DISTINCT category c FROM products ORDER BY c').all().map(x=>x.c)}));

app.post('/api/signup',wrap((q,r)=>{const{email,name,password}=q.body;
  if(!/^\S+@\S+\.\S+$/.test(email||''))throw new Error('Enter a valid email');
  if((password||'').length<6)throw new Error('Password needs at least 6 characters');
  if(!name)throw new Error('Enter your name');
  let id;try{id=addUser(email,name,password)}catch{throw new Error('That email is already registered')}
  r.json({token:session(id),user:{id,email,name,is_admin:0}})}));
app.post('/api/login',wrap((q,r)=>{const u=db.prepare('SELECT * FROM users WHERE email=?').get((q.body.email||'').trim().toLowerCase());
  if(!u||hash(q.body.password||'',u.salt)!==u.hash)throw new Error('Wrong email or password');
  r.json({token:session(u.id),user:pub(u)})}));
app.post('/api/admin/login',wrap((q,r)=>{
  const raw=(q.body.email||'').trim().toLowerCase();
  const email=raw==='admin'?'admin@threadline.com':raw;
  const u=db.prepare('SELECT * FROM users WHERE email=?').get(email);
  if(!u||hash(q.body.password||'',u.salt)!==u.hash)throw new Error('Wrong admin email or password');
  if(!u.is_admin)return r.status(403).json({error:'This portal is for admin accounts only'});
  r.json({token:session(u.id),user:pub(u)})}));
app.post('/api/logout',auth,(q,r)=>{db.prepare('DELETE FROM sessions WHERE token=?').run(q.headers.authorization.slice(7));r.json({})});
app.get('/api/me',auth,(q,r)=>r.json(q.user));
app.get('/api/account',auth,wrap((q,r)=>{
  const user=db.prepare('SELECT id,email,name,is_admin,created,phone,address FROM users WHERE id=?').get(q.user.id);
  const custOrders=user.is_admin?[]:orders('WHERE o.user_id=?')(user.id);
  const cart_count=user.is_admin?0:cartRows(user.id).reduce((t,i)=>t+i.qty,0);
  const wishlist_count=user.is_admin?0:wishlistDb.prepare('SELECT COUNT(*) n FROM wishlist WHERE user_id=?').get(user.id).n;
  const reviews=user.is_admin?[]:reviewsDb.prepare('SELECT id,product_id,product_name,rating,comment,updated FROM reviews WHERE user_id=? ORDER BY updated DESC,id DESC').all(user.id);
  r.json({
    user,
    orders:custOrders,
    cart_count,
    wishlist_count,
    reviews
  });
}));
app.put('/api/account',auth,wrap((q,r)=>{
  const name=String(q.body.name||'').trim();
  if(!name)throw new Error('Name cannot be empty');
  const phone=String(q.body.phone||'').trim().slice(0,30);
  const address=String(q.body.address||'').trim().slice(0,300);
  db.prepare('UPDATE users SET name=?,phone=?,address=? WHERE id=?').run(name,phone,address,q.user.id);
  const user=db.prepare('SELECT id,email,name,is_admin,created,phone,address FROM users WHERE id=?').get(q.user.id);
  r.json({user});
}));

app.get('/api/products',wrap((q,r)=>{const{gender,category,size,colour,min,max,q:s}=q.query;let sql='SELECT * FROM products p WHERE 1=1';const a=[];
  if(gender){sql+=' AND gender=?';a.push(gender)}if(category){sql+=' AND category=?';a.push(category)}
  if(min){sql+=' AND price>=?';a.push(+min)}if(max){sql+=' AND price<=?';a.push(+max)}
  if(s){sql+=' AND (name LIKE ? OR fabric LIKE ?)';a.push(`%${s}%`,`%${s}%`)}
  if(size||colour){sql+=' AND EXISTS(SELECT 1 FROM stock k WHERE k.product_id=p.id AND k.qty>0'+(size?' AND k.size=?':'')+(colour?' AND k.colour=?':'')+')';if(size)a.push(size);if(colour)a.push(colour)}
  r.json(hydrate(db.prepare(sql+' ORDER BY id').all(...a)))}));
app.get('/api/products/:id',wrap((q,r)=>{const p=db.prepare('SELECT * FROM products WHERE id=?').get(q.params.id);if(!p)throw new Error('Product not found');r.json(hydrate([p])[0])}));
app.get('/api/products/:id/reviews',wrap((q,r)=>{const p=db.prepare('SELECT id FROM products WHERE id=?').get(q.params.id);if(!p)throw new Error('Product not found');r.json(productReviewsPayload(+q.params.id))}));
app.post('/api/products/:id/reviews',auth,wrap((q,r)=>{
  if(q.user.is_admin)return r.status(403).json({error:'Admin account cannot submit customer reviews'});
  const pid=+q.params.id,p=db.prepare('SELECT id,name FROM products WHERE id=?').get(pid);
  if(!p)throw new Error('Product not found');
  const rating=Number(q.body.rating);
  if(!Number.isInteger(rating)||rating<1||rating>5)throw new Error('Select a star rating from 1 to 5');
  const comment=String(q.body.comment||'').trim().slice(0,1000);
  reviewsDb.prepare(`INSERT INTO reviews(product_id,user_id,user_name,user_email,product_name,rating,comment)
    VALUES(?,?,?,?,?,?,?) ON CONFLICT(product_id,user_id) DO UPDATE SET
    user_name=excluded.user_name,user_email=excluded.user_email,product_name=excluded.product_name,
    rating=excluded.rating,comment=excluded.comment,updated=CURRENT_TIMESTAMP`)
    .run(pid,q.user.id,q.user.name,q.user.email,p.name,rating,comment);
  r.json({saved:true,...productReviewsPayload(pid)});
}));
app.delete('/api/products/:id/reviews',auth,wrap((q,r)=>{
  const pid=+q.params.id;
  reviewsDb.prepare('DELETE FROM reviews WHERE product_id=? AND user_id=?').run(pid,q.user.id);
  r.json({deleted:true,...productReviewsPayload(pid)});
}));

function wishlistRows(userId){
  const rows=wishlistDb.prepare('SELECT id,product_id,size,colour,created FROM wishlist WHERE user_id=? ORDER BY id DESC').all(userId);
  if(!rows.length)return [];
  const prodMap=new Map(hydrate(db.prepare('SELECT * FROM products').all()).map(p=>[p.id,p]));
  return rows.map(w=>{
    const p=prodMap.get(w.product_id);
    if(!p)return null;
    return {...w,name:p.name,gender:p.gender,category:p.category,price:p.price,image:p.image,colours:p.colours,stock:p.stock};
  }).filter(Boolean);
}
app.get('/api/wishlist',auth,(q,r)=>r.json(q.user.is_admin?[]:wishlistRows(q.user.id)));
app.post('/api/wishlist',auth,wrap((q,r)=>{
  if(q.user.is_admin)return r.status(403).json({error:'Admin account cannot use customer wishlist'});
  const pid=+q.body.product_id;
  const p=db.prepare('SELECT id,name FROM products WHERE id=?').get(pid);
  if(!p)throw new Error('Product not found');
  const size=String(q.body.size||'').trim(),colour=String(q.body.colour||'').trim();
  wishlistDb.prepare(`INSERT INTO wishlist(user_id,user_name,user_email,product_id,product_name,size,colour)
    VALUES(?,?,?,?,?,?,?) ON CONFLICT(user_id,product_id) DO UPDATE SET
    user_name=excluded.user_name,user_email=excluded.user_email,product_name=excluded.product_name,
    size=CASE WHEN excluded.size!='' THEN excluded.size ELSE wishlist.size END,
    colour=CASE WHEN excluded.colour!='' THEN excluded.colour ELSE wishlist.colour END`)
    .run(q.user.id,q.user.name,q.user.email,pid,p.name,size,colour);
  r.json({saved:true,items:wishlistRows(q.user.id)});
}));
app.delete('/api/wishlist/:productId',auth,wrap((q,r)=>{
  const pid=+q.params.productId;
  wishlistDb.prepare('DELETE FROM wishlist WHERE user_id=? AND product_id=?').run(q.user.id,pid);
  r.json({deleted:true,items:wishlistRows(q.user.id)});
}));

const cartRows=id=>db.prepare(`SELECT c.product_id,c.size,c.colour,c.qty,p.name,p.price,p.image,
  (SELECT qty FROM stock k WHERE k.product_id=c.product_id AND k.size=c.size AND k.colour=c.colour) avail FROM cart c JOIN products p ON p.id=c.product_id WHERE c.user_id=? ORDER BY c.rowid`).all(id);
app.get('/api/cart',auth,(q,r)=>r.json(cartRows(q.user.id)));
app.post('/api/cart',auth,wrap((q,r)=>{const{product_id,size,colour}=q.body,qty=Math.max(1,parseInt(q.body.qty)||1);
  if(!size||!colour)throw new Error('Pick a size and a colour first');
  const k=db.prepare('SELECT qty FROM stock WHERE product_id=? AND size=? AND colour=?').get(product_id,size,colour);
  if(!k)throw new Error('That size and colour does not exist');
  const have=db.prepare('SELECT qty FROM cart WHERE user_id=? AND product_id=? AND size=? AND colour=?').get(q.user.id,product_id,size,colour)?.qty||0;
  if(have+qty>k.qty)throw new Error(k.qty?`Only ${k.qty} left in ${size} / ${colour}`:`${size} / ${colour} is out of stock`);
  db.prepare('INSERT INTO cart VALUES(?,?,?,?,?) ON CONFLICT(user_id,product_id,size,colour) DO UPDATE SET qty=qty+excluded.qty').run(q.user.id,product_id,size,colour,qty);
  r.json(cartRows(q.user.id))}));
app.delete('/api/cart',auth,wrap((q,r)=>{const{product_id,size,colour}=q.body;
  db.prepare('DELETE FROM cart WHERE user_id=? AND product_id=? AND size=? AND colour=?').run(q.user.id,product_id,size,colour);r.json(cartRows(q.user.id))}));

app.post('/api/checkout',auth,wrap((q,r)=>{
  if(!/^\d{16}$/.test(String(q.body.card||'').replace(/\s/g,'')))throw new Error('Enter a 16-digit test card number');
  const id=db.transaction(()=>{const items=cartRows(q.user.id);if(!items.length)throw new Error('Your cart is empty');
    const total=items.reduce((t,i)=>t+i.price*i.qty,0);
    const oid=db.prepare('INSERT INTO orders(user_id,total) VALUES(?,?)').run(q.user.id,total).lastInsertRowid;
    for(const i of items){
      if(!db.prepare('UPDATE stock SET qty=qty-? WHERE product_id=? AND size=? AND colour=? AND qty>=?').run(i.qty,i.product_id,i.size,i.colour,i.qty).changes)
        throw new Error(`${i.name} (${i.size}, ${i.colour}) no longer has enough stock`);
      db.prepare('INSERT INTO order_items VALUES(?,?,?,?,?,?,?)').run(oid,i.product_id,i.name,i.size,i.colour,i.qty,i.price)}
    db.prepare('DELETE FROM cart WHERE user_id=?').run(q.user.id);return oid})();
  r.json({order_id:id})}));
const orders=where=>(...a)=>db.prepare(`SELECT o.*,u.email,u.name customer_name FROM orders o JOIN users u ON u.id=o.user_id ${where} ORDER BY o.id DESC`).all(...a)
  .map(o=>({...o,items:db.prepare('SELECT * FROM order_items WHERE order_id=?').all(o.id)}));
app.get('/api/orders',auth,(q,r)=>r.json(orders('WHERE o.user_id=?')(q.user.id)));
app.get('/api/admin/orders',admin,(q,r)=>r.json(orders('')()));
app.get('/api/admin/items',admin,wrap((q,r)=>{
  const sales=new Map(db.prepare('SELECT product_id,COALESCE(SUM(qty),0) units_sold,COALESCE(SUM(qty*price),0) revenue,COUNT(DISTINCT order_id) order_count FROM order_items GROUP BY product_id').all().map(x=>[x.product_id,x]));
  const wishCounts=new Map(wishlistDb.prepare('SELECT product_id,COUNT(*) n FROM wishlist GROUP BY product_id').all().map(x=>[x.product_id,x.n]));
  const items=hydrate(db.prepare('SELECT * FROM products ORDER BY id DESC').all()).map(p=>{
    let total_stock=0,low_stock_variants=0,out_of_stock_variants=0;
    for(const c of p.colours)for(const s of SIZES){
      const qty=p.stock[c]?.[s]||0;
      total_stock+=qty;
      if(qty===0)out_of_stock_variants++;
      else if(qty<=3)low_stock_variants++;
    }
    const st=sales.get(p.id)||{units_sold:0,revenue:0,order_count:0};
    return {...p,total_stock,low_stock_variants,out_of_stock_variants,units_sold:st.units_sold,revenue:st.revenue,order_count:st.order_count,wishlist_count:wishCounts.get(p.id)||0};
  });
  r.json(items);
}));
app.get('/api/admin/customers',admin,wrap((q,r)=>{
  const users=db.prepare('SELECT id,email,name,created,phone,address FROM users WHERE is_admin=0 ORDER BY id DESC').all();
  const revCounts=new Map(reviewsDb.prepare('SELECT user_id,COUNT(*) n FROM reviews GROUP BY user_id').all().map(x=>[x.user_id,x.n]));
  const prodMap=new Map(db.prepare('SELECT id,name,price FROM products').all().map(p=>[p.id,p]));
  const customers=users.map(u=>{
    const custOrders=orders('WHERE o.user_id=?')(u.id);
    const cart_items=cartRows(u.id);
    const wishlist_items=wishlistDb.prepare('SELECT id,product_id,product_name,size,colour,created FROM wishlist WHERE user_id=? ORDER BY id DESC').all(u.id)
      .map(w=>{const p=prodMap.get(w.product_id);return {...w,name:p?p.name:w.product_name,price:p?p.price:0}});
    return {
      ...u,
      order_count:custOrders.length,
      total_spent:custOrders.reduce((t,o)=>t+o.total,0),
      last_order:custOrders[0]?.created||null,
      cart_count:cart_items.reduce((t,i)=>t+i.qty,0),
      review_count:revCounts.get(u.id)||0,
      wishlist_count:wishlist_items.length,
      wishlist_items,
      orders:custOrders,
      cart_items
    };
  });
  r.json(customers);
}));
app.get('/api/admin/wishlist',admin,wrap((q,r)=>{
  const rows=wishlistDb.prepare('SELECT * FROM wishlist ORDER BY created DESC,id DESC').all();
  const prodMap=new Map(db.prepare('SELECT id,name,gender,category,price FROM products').all().map(p=>[p.id,p]));
  const custSet=new Set(),prodCounts=new Map();
  let total_value=0;
  const items=rows.map(w=>{
    custSet.add(w.user_id);
    const p=prodMap.get(w.product_id);
    const pname=p?p.name:(w.product_name||'Deleted product');
    const price=p?p.price:0;
    total_value+=price;
    const prev=prodCounts.get(w.product_id)||{product_id:w.product_id,product_name:pname,count:0};
    prev.count++;prodCounts.set(w.product_id,prev);
    return {...w,product_name:pname,product_category:p?.category||'',product_gender:p?.gender||'',price};
  });
  const top_products=[...prodCounts.values()].sort((a,b)=>b.count-a.count).slice(0,5);
  r.json({
    summary:{total_items:items.length,unique_customers:custSet.size,unique_products:prodCounts.size,total_value,top_products},
    items
  });
}));
app.delete('/api/admin/wishlist/:id',admin,wrap((q,r)=>{
  const id=+q.params.id;
  if(!wishlistDb.prepare('DELETE FROM wishlist WHERE id=?').run(id).changes)throw new Error('Wishlist entry not found');
  r.json({deleted:true,id});
}));
app.get('/api/admin/reviews',admin,wrap((q,r)=>{
  const rows=reviewsDb.prepare('SELECT * FROM reviews ORDER BY updated DESC,id DESC').all();
  const prodMap=new Map(db.prepare('SELECT id,name,gender,category,price FROM products').all().map(p=>[p.id,p]));
  const breakdown={5:0,4:0,3:0,2:0,1:0};
  let sum=0;const prodSet=new Set();
  const reviews=rows.map(rv=>{
    sum+=rv.rating;breakdown[rv.rating]=(breakdown[rv.rating]||0)+1;prodSet.add(rv.product_id);
    const p=prodMap.get(rv.product_id);
    return {...rv,product_name:p?p.name:(rv.product_name||'Deleted product'),product_category:p?.category||'',product_gender:p?.gender||''};
  });
  r.json({
    summary:{total_reviews:reviews.length,avg_rating:reviews.length?Math.round((sum/reviews.length)*10)/10:0,reviewed_products:prodSet.size,breakdown},
    reviews
  });
}));
app.delete('/api/admin/reviews/:id',admin,wrap((q,r)=>{
  const id=+q.params.id;
  if(!reviewsDb.prepare('DELETE FROM reviews WHERE id=?').run(id).changes)throw new Error('Review not found');
  r.json({deleted:true,id});
}));
app.post('/api/admin/products',admin,wrap((q,r)=>r.json({id:saveProduct(null,q.body)})));
app.put('/api/admin/products/:id',admin,wrap((q,r)=>r.json({id:saveProduct(+q.params.id,q.body)})));
app.delete('/api/admin/products/:id',admin,wrap((q,r)=>{
  const id=+q.params.id;
  const p=db.prepare('SELECT id FROM products WHERE id=?').get(id);
  if(!p)throw new Error('Product not found');
  db.transaction(()=>{
    db.prepare('DELETE FROM cart WHERE product_id=?').run(id);
    db.prepare('DELETE FROM stock WHERE product_id=?').run(id);
    db.prepare('DELETE FROM products WHERE id=?').run(id);
  })();
  reviewsDb.prepare('DELETE FROM reviews WHERE product_id=?').run(id);
  wishlistDb.prepare('DELETE FROM wishlist WHERE product_id=?').run(id);
  r.json({deleted:true,id});
}));
app.listen(process.env.PORT||3000,()=>console.log('ThreadLine on http://localhost:'+(process.env.PORT||3000)));
