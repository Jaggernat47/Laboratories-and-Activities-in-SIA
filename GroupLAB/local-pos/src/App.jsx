import { useEffect, useState } from 'react';

export default function App() {
  const apiUrl=(import.meta.env.VITE_API_URL||'').replace(/\/+$/,'');
  const [products,setProducts]=useState([]);
  const [cart,setCart]=useState([]);
  const [showLog,setShowLog]=useState(false);
  const [logs,setLogs]=useState([]);

  const fetchJson=async(path,opts)=>{
    const res=await fetch(`${apiUrl}${path}`,opts);
    const type=res.headers.get('content-type')||'';
    if(!res.ok||!type.includes('application/json')) throw new Error(`Bad response ${res.status}`);
    return res.json();
  };
  const fetchProducts=()=>fetchJson('/api/products').then(setProducts).catch(e=>console.error(e.message));
  useEffect(()=>{fetchProducts();const timer=setInterval(fetchProducts,5000);return()=>clearInterval(timer)},[apiUrl]);

  const addToCart=p=>setCart(prev=>{
    const existing=prev.find(i=>i.id===p.id);
    return existing?prev.map(i=>i.id===p.id?{...i,cartQuantity:i.cartQuantity+1}:i):[...prev,{...p,cartQuantity:1}];
  });
  const checkout=async()=>{
    if(!cart.length)return alert('Your cart is empty.');
    const totalAmount=cart.reduce((sum,i)=>sum+Number(i.price)*i.cartQuantity,0).toFixed(2);
    try{await fetchJson('/api/checkout',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({cart,totalAmount})});setCart([]);fetchProducts();alert('Local sale completed.');}
    catch(e){alert(`Checkout failed: ${e.message}`);}
  };
  const forceSync=async()=>{
    try{const result=await fetchJson('/api/force-sync',{method:'POST'});alert(`Force sync complete. Synced up: ${result.syncedUp}, synced down: ${result.syncedDown}`);fetchProducts();}
    catch(e){alert(`Force sync failed: ${e.message}`);}
  };
  const openLog=async()=>{
    try{setLogs(await fetchJson('/api/sync-log'));setShowLog(true);}catch(e){alert(`Failed to load sync log: ${e.message}`);}
  };
  const totalItems=cart.reduce((s,i)=>s+i.cartQuantity,0);

  return <div style={styles.app}>
    <header style={styles.header}><h1 style={styles.logo}>ThreadSync POS</h1><p>In-store point of sale</p>
      <div style={styles.actions}><div style={styles.cartBadge}>Cart: {totalItems} items</div><button style={styles.utilityBtn} onClick={forceSync}>Force Sync</button><button style={styles.utilityBtn} onClick={openLog}>View Sync Log</button></div>
    </header>
    <main style={styles.grid}>{products.map(p=><div key={p.id} style={styles.card} className="pos-card">
      <img src={p.image_url} alt={p.name} style={styles.image}/><span style={styles.category}>{p.category||'Uncategorized'}</span><h3 style={styles.productName}>{p.name}</h3>
      <p style={styles.price}>${p.price}</p><p style={styles.stock}>In stock: {p.quantity}</p><button style={styles.button} onClick={()=>addToCart(p)}>Add to Cart</button>
    </div>)}</main>
    {cart.length>0&&<div style={styles.cartBar}><span>Items: {totalItems}</span><span>Total: ${cart.reduce((s,i)=>s+Number(i.price)*i.cartQuantity,0).toFixed(2)}</span><button style={styles.checkoutBtn} onClick={checkout}>Checkout</button></div>}
    {showLog&&<div style={styles.modalBg} onClick={()=>setShowLog(false)}><div style={styles.modal} onClick={e=>e.stopPropagation()}>
      <h2 style={{marginTop:0}}>Sync Log</h2><div style={styles.logList}>{logs.map(log=><div key={log.id} style={styles.logRow}><strong>{log.event_type}</strong><span>{log.details}</span><small>{new Date(log.created_at).toLocaleString()}</small></div>)}</div>
      <button style={styles.utilityBtn} onClick={()=>setShowLog(false)}>Close</button>
    </div></div>}
  </div>;
}

const styles={
  app:{fontFamily:"'Segoe UI',system-ui,sans-serif",background:'linear-gradient(135deg,#fdfbfb,#ebedee)',minHeight:'100vh',paddingBottom:'6rem'},
  header:{background:'linear-gradient(90deg,#2d3436,#636e72)',padding:'2rem',textAlign:'center',color:'#fff',borderRadius:'0 0 2rem 2rem'},
  logo:{fontSize:'2.5rem',margin:0},actions:{display:'flex',justifyContent:'center',alignItems:'center',gap:'0.8rem',marginTop:'1rem'},cartBadge:{background:'rgba(255,255,255,.3)',padding:'0.4rem 1rem',borderRadius:'2rem',fontWeight:'bold'},utilityBtn:{padding:'0.5rem 1rem',border:'none',borderRadius:'2rem',background:'#fff',color:'#2d3436',fontWeight:'bold',cursor:'pointer'},
  grid:{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(220px,1fr))',gap:'1.5rem',padding:'2rem',maxWidth:'1200px',margin:'0 auto'},card:{background:'#fff',borderRadius:'1.2rem',padding:'1.2rem',textAlign:'center',boxShadow:'0 6px 20px rgba(0,0,0,.08)',display:'flex',flexDirection:'column',alignItems:'center',gap:'0.4rem',transition:'transform .18s'},
  image:{width:'100%',height:'160px',objectFit:'cover',borderRadius:'0.8rem'},category:{fontSize:'0.75rem',textTransform:'uppercase',color:'#888',background:'#f0f0f0',padding:'0.2rem 0.8rem',borderRadius:'1rem'},productName:{margin:'0.2rem 0'},price:{fontWeight:'bold',color:'#ff6b6b',margin:0},stock:{fontSize:'0.85rem',color:'#555',margin:0},
  button:{marginTop:'0.4rem',padding:'0.6rem 1.2rem',border:'none',borderRadius:'2rem',background:'linear-gradient(90deg,#48dbfb,#0abde3)',color:'#fff',fontWeight:'bold',cursor:'pointer'},cartBar:{position:'fixed',bottom:0,left:0,right:0,background:'#2d3436',color:'#fff',display:'flex',justifyContent:'space-around',alignItems:'center',padding:'1rem 2rem'},checkoutBtn:{padding:'0.7rem 2rem',border:'none',borderRadius:'2rem',background:'#00b894',color:'#fff',fontWeight:'bold'},
  modalBg:{position:'fixed',inset:0,background:'rgba(0,0,0,.5)',display:'flex',justifyContent:'center',alignItems:'center',zIndex:100},modal:{background:'#fff',width:'min(620px,90vw)',maxHeight:'80vh',overflowY:'auto',borderRadius:'1rem',padding:'1.5rem'},logList:{display:'grid',gap:'0.5rem',marginBottom:'1rem'},logRow:{display:'grid',gridTemplateColumns:'100px 1fr',gap:'0.5rem',padding:'0.6rem',background:'#f5f5f5',borderRadius:'0.5rem'}, 
};
