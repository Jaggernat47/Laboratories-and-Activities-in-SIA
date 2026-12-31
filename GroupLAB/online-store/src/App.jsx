import { useEffect, useState } from 'react';

const EMPTY_FORM = { name:'',category_id:'',price:'',description:'',imageSource:'',previewUrl:'' };

export default function App() {
  const apiUrl=(import.meta.env.VITE_API_URL||'').replace(/\/+$/,'');
  const [products,setProducts]=useState([]);
  const [categories,setCategories]=useState([]);
  const [cart,setCart]=useState([]);
  const [search,setSearch]=useState('');
  const [categoryFilter,setCategoryFilter]=useState('');
  const [showForm,setShowForm]=useState(false);
  const [showCategoryModal,setShowCategoryModal]=useState(false);
  const [showStockModal,setShowStockModal]=useState(false);
  const [editingId,setEditingId]=useState(null);
  const [stockProduct,setStockProduct]=useState(null);
  const [stockAdjustment,setStockAdjustment]=useState('');
  const [newCategoryName,setNewCategoryName]=useState('');
  const [form,setForm]=useState(EMPTY_FORM);
  const [uploading,setUploading]=useState(false);

  const fetchJson=async(path,opts)=>{
    const res=await fetch(`${apiUrl}${path}`,opts);
    const type=res.headers.get('content-type')||'';
    if(!res.ok||!type.includes('application/json')) throw new Error(`Bad response ${res.status} from ${apiUrl}${path}`);
    return res.json();
  };
  const fetchProducts=()=>fetchJson('/api/products').then(setProducts).catch(e=>console.error(e.message));
  const fetchCategories=()=>fetchJson('/api/categories').then(setCategories).catch(e=>console.error(e.message));

  useEffect(()=>{
    fetchProducts(); fetchCategories();
    const timer=setInterval(fetchProducts,5000);
    return()=>clearInterval(timer);
  },[apiUrl]);

  const addToCart=(p)=>setCart(prev=>{
    const existing=prev.find(i=>i.id===p.id);
    return existing
      ? prev.map(i=>i.id===p.id?{...i,cartQuantity:i.cartQuantity+1}:i)
      : [...prev,{...p,cartQuantity:1}];
  });
  const checkout=async()=>{
    if(!cart.length)return alert('Your cart is empty.');
    const totalAmount=cart.reduce((sum,i)=>sum+Number(i.price)*i.cartQuantity,0).toFixed(2);
    try{await fetchJson('/api/store-checkout',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({cart,totalAmount})});setCart([]);fetchProducts();alert('Order placed successfully.');}
    catch(e){alert(`Checkout failed: ${e.message}`);}
  };
  const openAdd=()=>{setEditingId(null);setForm(EMPTY_FORM);setShowForm(true)};
  const openEdit=(p)=>{setEditingId(p.id);setForm({name:p.name,category_id:p.category_id??'',price:p.price,description:p.description||'',imageSource:'',previewUrl:p.image_url||''});setShowForm(true)};
  const handleFile=(e)=>{
    const file=e.target.files[0]; if(!file)return;
    if(file.size>4*1024*1024){alert('Please choose an image under 4 MB.');return;}
    const reader=new FileReader();reader.onload=()=>setForm(v=>({...v,imageSource:reader.result,previewUrl:reader.result}));reader.readAsDataURL(file);
  };
  const saveProduct=async()=>{
    if(!form.name||!form.price)return alert('Name and Price are required.');
    setUploading(true);
    try{
      const payload={name:form.name,category_id:form.category_id?Number(form.category_id):null,price:Number(form.price),description:form.description,imageSource:form.imageSource||null};
      await fetchJson(editingId?`/api/products/${editingId}`:'/api/products',{method:editingId?'PUT':'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
      setShowForm(false);setForm(EMPTY_FORM);fetchProducts();
    }catch(e){alert(`Save failed: ${e.message}`);}finally{setUploading(false)}
  };
  const addCategory=async()=>{
    if(!newCategoryName.trim())return alert('Enter a category name.');
    try{await fetchJson('/api/categories',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:newCategoryName.trim()})});setNewCategoryName('');fetchCategories();alert('Category added.');}
    catch(e){alert(`Failed: ${e.message}`);}
  };
  const applyStock=async()=>{
    const adjustment=Number(stockAdjustment);
    if(!Number.isFinite(adjustment)||adjustment===0)return alert('Enter a non-zero number.');
    try{await fetchJson(`/api/products/${stockProduct.id}/stock`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({adjustment})});setShowStockModal(false);setStockAdjustment('');fetchProducts();}
    catch(e){alert(`Failed: ${e.message}`);}
  };
  const deleteProduct=async(p)=>{
    if(!window.confirm(`Are you sure you want to delete "${p.name}"?`))return;
    try{await fetchJson(`/api/products/${p.id}`,{method:'DELETE'});fetchProducts();}
    catch(e){alert(e.message);}
  };

  const filtered=products.filter(p=>{
    const matchesSearch=p.name.toLowerCase().includes(search.toLowerCase());
    const matchesCategory=!categoryFilter||String(p.category_id)===categoryFilter;
    return matchesSearch&&matchesCategory;
  });
  const totalItems=cart.reduce((s,i)=>s+i.cartQuantity,0);

  return <div style={styles.app}>
    <header style={styles.header}>
      <h1 style={styles.logo}>ThreadSync</h1><p style={styles.tagline}>Wear the vibe. Sync the style.</p>
      <div style={styles.headerBar}>
        <div style={styles.cartBadge}>Cart: {totalItems} items</div>
        <button style={styles.adminBtn} onClick={openAdd}>Add Product</button>
        <button style={styles.adminBtn} onClick={()=>setShowCategoryModal(true)}>Manage Categories</button>
      </div>
    </header>
    <div style={styles.filters}>
      <input style={styles.filterInput} placeholder="Search products..." value={search} onChange={e=>setSearch(e.target.value)} />
      <select style={styles.filterInput} value={categoryFilter} onChange={e=>setCategoryFilter(e.target.value)}>
        <option value="">All Categories</option>{categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}
      </select>
    </div>
    <main style={styles.grid}>
      {filtered.length===0?<p style={styles.noResults}>No products found</p>:filtered.map(p=>
        <div key={p.id} style={styles.card} className="product-card">
          <img src={p.image_url} alt={p.name} style={styles.image}/>
          <span style={styles.category}>{p.category||'Uncategorized'}</span>
          <h3 style={styles.productName}>{p.name}</h3>
          <p style={styles.price}>${p.price}</p><p style={styles.stock}>In stock: {p.quantity}</p>
          <button style={styles.button} onClick={()=>addToCart(p)}>Add to Cart</button>
          <div style={styles.cardActions}>
            <button style={styles.editBtn} onClick={()=>openEdit(p)}>Edit</button>
            <button style={styles.editBtn} onClick={()=>{setStockProduct(p);setStockAdjustment('');setShowStockModal(true)}}>Stock</button>
            <button style={styles.deleteBtn} onClick={()=>deleteProduct(p)}>Delete</button>
          </div>
          <span style={styles.idBadge}>ID: {p.id} | category_id: {p.category_id}</span>
        </div>)}
    </main>
    {cart.length>0&&<div style={styles.cartBar}><span>Items: {totalItems}</span><span>Total: ${cart.reduce((s,i)=>s+Number(i.price)*i.cartQuantity,0).toFixed(2)}</span><button style={styles.checkoutBtn} onClick={checkout}>Checkout</button></div>}

    {showForm&&<div style={styles.modalBg} onClick={()=>!uploading&&setShowForm(false)}><div style={styles.modal} onClick={e=>e.stopPropagation()}>
      <h2 style={{marginTop:0}}>{editingId?'Edit Product':'Add New Product'}</h2>
      <label style={styles.label}>Product Name *</label><input style={styles.input} value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/>
      <label style={styles.label}>Category</label><select style={styles.input} value={form.category_id} onChange={e=>setForm({...form,category_id:e.target.value})}><option value="">Select</option>{categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select>
      <label style={styles.label}>Price (USD) *</label><input style={styles.input} type="number" step="0.01" value={form.price} onChange={e=>setForm({...form,price:e.target.value})}/>
      <label style={styles.label}>Description</label><textarea style={{...styles.input,minHeight:'60px'}} value={form.description} onChange={e=>setForm({...form,description:e.target.value})}/>
      <label style={styles.label}>Product Image</label><input type="file" accept="image/*" onChange={handleFile} style={styles.input}/>
      <input style={styles.input} value={form.imageSource.startsWith('data:')?'':form.imageSource} onChange={e=>setForm({...form,imageSource:e.target.value.trim(),previewUrl:e.target.value.trim()})} placeholder="https://example.com/image.jpg"/>
      {form.previewUrl&&<img src={form.previewUrl} alt="preview" style={styles.preview}/>}
      <div style={styles.modalActions}><button style={styles.saveBtn} onClick={saveProduct} disabled={uploading}>{uploading?'Uploading...':'Save'}</button><button style={styles.cancelBtn} onClick={()=>setShowForm(false)} disabled={uploading}>Cancel</button></div>
    </div></div>}

    {showCategoryModal&&<div style={styles.modalBg} onClick={()=>setShowCategoryModal(false)}><div style={styles.modal} onClick={e=>e.stopPropagation()}>
      <h2 style={{marginTop:0}}>Manage Categories</h2><input style={styles.input} placeholder="New category name" value={newCategoryName} onChange={e=>setNewCategoryName(e.target.value)} />
      <button style={{...styles.saveBtn,width:'100%',marginTop:'0.6rem'}} onClick={addCategory}>Add Category</button>
      <h3>Existing Categories</h3><ul>{categories.map(c=><li key={c.id}>{c.name} (ID: {c.id})</li>)}</ul>
      <button style={styles.cancelBtn} onClick={()=>setShowCategoryModal(false)}>Close</button>
    </div></div>}

    {showStockModal&&stockProduct&&<div style={styles.modalBg} onClick={()=>setShowStockModal(false)}><div style={{...styles.modal,maxWidth:'360px'}} onClick={e=>e.stopPropagation()}>
      <h2 style={{marginTop:0}}>Adjust Stock</h2><p>{stockProduct.name}</p><p><strong>Current stock: {stockProduct.quantity}</strong></p>
      <input style={styles.input} type="number" value={stockAdjustment} onChange={e=>setStockAdjustment(e.target.value)} placeholder="Use positive or negative number"/>
      <div style={styles.modalActions}><button style={styles.saveBtn} onClick={applyStock}>Apply</button><button style={styles.cancelBtn} onClick={()=>setShowStockModal(false)}>Cancel</button></div>
    </div></div>}
  </div>;
}

const styles={
  app:{fontFamily:"'Segoe UI',system-ui,sans-serif",background:'linear-gradient(135deg,#fdfbfb 0%,#ebedee 100%)',minHeight:'100vh',paddingBottom:'6rem'},
  header:{background:'linear-gradient(90deg,#7f00ff,#e100ff,#ff5f9e)',padding:'2rem',textAlign:'center',color:'#fff',borderRadius:'0 0 2rem 2rem',boxShadow:'0 4px 12px rgba(0,0,0,.1)'},
  logo:{fontSize:'2.5rem',margin:0},tagline:{margin:'0.5rem 0',fontSize:'1.1rem'},
  headerBar:{display:'flex',gap:'1rem',justifyContent:'center',marginTop:'1rem'},cartBadge:{background:'rgba(255,255,255,.3)',padding:'0.4rem 1rem',borderRadius:'2rem',fontWeight:'bold'},
  adminBtn:{padding:'0.5rem 1rem',border:'none',borderRadius:'2rem',background:'#fff',color:'#7f00ff',fontWeight:'bold',cursor:'pointer'},
  filters:{display:'flex',gap:'1rem',padding:'1rem 2rem',maxWidth:'1200px',margin:'0 auto'},filterInput:{flex:1,padding:'0.8rem',borderRadius:'2rem',border:'1px solid #ddd'},
  grid:{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(220px,1fr))',gap:'1.5rem',padding:'2rem',maxWidth:'1200px',margin:'0 auto'},noResults:{gridColumn:'1/-1',textAlign:'center',padding:'2rem',color:'#888'},
  card:{background:'#fff',borderRadius:'1.2rem',padding:'1.2rem',textAlign:'center',boxShadow:'0 6px 20px rgba(0,0,0,.08)',display:'flex',flexDirection:'column',alignItems:'center',gap:'0.4rem',transition:'transform .18s ease,box-shadow .18s ease'},
  image:{width:'100%',height:'160px',objectFit:'cover',borderRadius:'0.8rem',marginBottom:'0.5rem'},category:{fontSize:'0.75rem',textTransform:'uppercase',letterSpacing:'1px',color:'#888',background:'#f0f0f0',padding:'0.2rem 0.8rem',borderRadius:'1rem'},
  productName:{margin:'0.2rem 0',fontSize:'1rem'},price:{fontWeight:'bold',color:'#7f00ff',fontSize:'1.1rem',margin:0},stock:{fontSize:'0.85rem',color:'#555',margin:0},
  button:{marginTop:'0.4rem',padding:'0.6rem 1.2rem',border:'none',borderRadius:'2rem',background:'linear-gradient(90deg,#7f00ff,#e100ff)',color:'#fff',fontWeight:'bold',cursor:'pointer'},
  cardActions:{display:'flex',gap:'0.35rem'},editBtn:{padding:'0.35rem 0.7rem',border:'none',borderRadius:'2rem',background:'#f0f0f0',color:'#555',cursor:'pointer',fontSize:'0.8rem'},deleteBtn:{padding:'0.35rem 0.7rem',border:'none',borderRadius:'2rem',background:'#ffe4e6',color:'#be123c',cursor:'pointer',fontSize:'0.8rem'},idBadge:{fontSize:'0.72rem',color:'#777',background:'#fafafa',padding:'0.2rem 0.5rem',borderRadius:'0.4rem'},
  cartBar:{position:'fixed',bottom:0,left:0,right:0,background:'#2d3436',color:'#fff',display:'flex',justifyContent:'space-around',alignItems:'center',padding:'1rem 2rem',fontSize:'1.1rem'},checkoutBtn:{padding:'0.7rem 2rem',border:'none',borderRadius:'2rem',background:'linear-gradient(90deg,#00b894,#00cec9)',color:'#fff',fontWeight:'bold',cursor:'pointer'},
  modalBg:{position:'fixed',inset:0,background:'rgba(0,0,0,.5)',display:'flex',justifyContent:'center',alignItems:'center',padding:'1rem',zIndex:100},modal:{background:'#fff',padding:'2rem',borderRadius:'1.2rem',width:'100%',maxWidth:'480px',maxHeight:'90vh',overflowY:'auto'},
  label:{display:'block',marginTop:'0.8rem',marginBottom:'0.2rem',fontSize:'0.85rem',color:'#555',fontWeight:600},input:{width:'100%',padding:'0.6rem',borderRadius:'0.5rem',border:'1px solid #ddd',boxSizing:'border-box',fontFamily:'inherit'},preview:{width:'100%',maxHeight:'200px',objectFit:'cover',borderRadius:'0.6rem',marginTop:'0.6rem'},
  modalActions:{display:'flex',gap:'0.6rem',marginTop:'1rem'},saveBtn:{padding:'0.7rem 1.5rem',border:'none',borderRadius:'2rem',background:'linear-gradient(90deg,#7f00ff,#e100ff)',color:'#fff',fontWeight:'bold',cursor:'pointer',flex:1},cancelBtn:{padding:'0.7rem 1.5rem',border:'1px solid #ddd',borderRadius:'2rem',background:'#fff',color:'#555',cursor:'pointer'}
};
