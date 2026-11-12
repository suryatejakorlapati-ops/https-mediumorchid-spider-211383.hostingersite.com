import { useCallback, useEffect, useRef, useState } from "react";
import { FiArrowLeft, FiFileText, FiImage, FiSave, FiX } from "react-icons/fi";
import { Link, useNavigate, useParams } from "react-router-dom";
import DynamicProductFields from "../../components/seller/DynamicProductFields";
import { getCategories, getCategoryFields } from "../../services/categoryService";
import { createProduct, getSellerAuthorizedBrands, getSellerProduct, updateProduct } from "../../services/productService";
import { apiMessage } from "../../lib/api";
import { useToast } from "../../context/ToastContext";

const empty = { categoryId: "", companyId: "", manufacturerAuthorizationId: "", productName: "", brand: "", description: "", availability: "in_stock", status: "active", attributes: {} };
const MAX_IMAGE_BYTES = 200 * 1024;
const MAX_PRODUCT_IMAGES = 8;
const IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);

function imageError(file) {
  if (!file) return "Choose at least one product image.";
  if (!IMAGE_TYPES.has(file.type)) return "Choose a PNG, JPEG, or WebP image.";
  if (file.size > MAX_IMAGE_BYTES) return "Product image must be 200 KB or smaller.";
  return "";
}

function readImage(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("Could not read the selected image."));
    reader.readAsDataURL(file);
  });
}

export default function ProductForm() {
  const { id } = useParams(), editing = Boolean(id), navigate = useNavigate(), { toast } = useToast();
  const [categories, setCategories] = useState([]), [brands, setBrands] = useState([]), [fields, setFields] = useState([]), [form, setForm] = useState(empty);
  const [errors, setErrors] = useState({}), [loading, setLoading] = useState(editing), [saving, setSaving] = useState(false);
  const [images, setImages] = useState([]), [existingImages, setExistingImages] = useState([]);
  const imagesRef = useRef([]);
  const [removedImageIds, setRemovedImageIds] = useState([]);
  const [documentName, setDocumentName] = useState("");
  const [suspension, setSuspension] = useState(null);

  useEffect(() => { getCategories().then(({ data }) => setCategories(data.data)).catch((error) => toast(apiMessage(error), "error")); }, [toast]);
  useEffect(() => { getSellerAuthorizedBrands().then(({ data }) => setBrands(data.data)).catch((error) => toast(apiMessage(error), "error")); }, [toast]);
  const loadFields = useCallback(async (categoryId) => { if (!categoryId) { setFields([]); return []; } const { data } = await getCategoryFields(categoryId); setFields(data.data); return data.data; }, []);
  useEffect(() => {
    if (!editing) return;
    getSellerProduct(id).then(async ({ data }) => {
      const product = data.product;
      await loadFields(product.categoryId);
      setForm({ categoryId: String(product.categoryId), companyId: String(product.companyId || ""), manufacturerAuthorizationId: product.manufacturerAuthorizationId ? String(product.manufacturerAuthorizationId) : product.companyId ? `legacy:${product.companyId}` : "", productName: product.productName, brand: product.brand, description: product.description, availability: product.availability || "in_stock", status: product.status, attributes: product.attributes || {} });
      if (product.status === "suspended") setSuspension({ productName: product.productName, reason: product.suspensionReason });
      setExistingImages(product.images?.length ? product.images.map(item => ({ id: Number(item.id), imageUrl: item.imageUrl })) : product.imageUrl ? [{ id: null, imageUrl: product.imageUrl }] : []);
    }).catch((error) => toast(apiMessage(error), "error")).finally(() => setLoading(false));
  }, [editing, id, loadFields, toast]);

  const selectCategory = async (value) => { setForm((current) => ({ ...current, categoryId: value, attributes: {} })); setErrors({}); try { await loadFields(value); } catch (error) { toast(apiMessage(error), "error"); } };
  const selectImages = async (fileList) => {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    if (imagesRef.current.length + existingImages.filter(item => !removedImageIds.includes(item.id)).length + files.length > MAX_PRODUCT_IMAGES) { setErrors(current => ({ ...current, image: `Choose no more than ${MAX_PRODUCT_IMAGES} images total.` })); return; }
    const invalid = files.map(imageError).find(Boolean);
    if (invalid) { setErrors(current => ({ ...current, image: invalid })); return; }
    try {
      const selected = await Promise.all(files.map(async file => ({ name: file.name, size: file.size, lastModified: file.lastModified, data: await readImage(file) })));
      const currentImages = imagesRef.current;
      const alreadySelected = new Set(currentImages.map(file => `${file.name}:${file.size}:${file.lastModified}`));
      const additions = selected.filter(file => !alreadySelected.has(`${file.name}:${file.size}:${file.lastModified}`));
      if (currentImages.length + existingImages.filter(item => !removedImageIds.includes(item.id)).length + additions.length > MAX_PRODUCT_IMAGES) { setErrors(current => ({ ...current, image: `Choose no more than ${MAX_PRODUCT_IMAGES} images total.` })); return; }
      imagesRef.current = [...currentImages, ...additions];
      setImages(imagesRef.current);
      setErrors(current => ({ ...current, image: "" }));
    }
    catch (readError) { setErrors(current => ({ ...current, image: readError.message })); }
  };
  const visibleExistingImages = existingImages.filter(item => !removedImageIds.includes(item.id));
  const validate = () => {
    const next = {};
    if (errors.image) next.image = errors.image;
    if (!form.categoryId) next.categoryId = "Category is required.";
    if (form.productName.trim().length < 2) next.productName = "Enter at least 2 characters.";
    const legacyBrand = editing && form.manufacturerAuthorizationId.startsWith("legacy:");
    if (!form.manufacturerAuthorizationId) next.manufacturerAuthorizationId = "Request and receive brand authorization before listing products.";
    if (form.description.trim().length < 10) next.description = "Description must contain at least 10 characters.";
    if (!editing && !images.length) next.image = "Choose at least one product image.";
    if (editing && !images.length && !visibleExistingImages.length) next.image = "Choose at least one product image.";
    const attributes = {};
    for (const field of fields) {
      const value = form.attributes[field.fieldKey];
      if (field.required && (value === undefined || value === null || String(value).trim() === "")) attributes[field.fieldKey] = `${field.fieldLabel} is required.`;
      else if (field.fieldType === "number" && value !== "" && !Number.isFinite(Number(value))) attributes[field.fieldKey] = `${field.fieldLabel} must be a number.`;
    }
    next.attributes = attributes; setErrors(next);
    return !next.categoryId && (!next.manufacturerAuthorizationId || legacyBrand) && !next.productName && !next.description && !next.image && !Object.keys(attributes).length;
  };
  const submit = async (event) => {
    event.preventDefault();
    if (!validate()) return toast("Please correct the highlighted fields.", "error");
    setSaving(true);
    try {
      const legacyAuthorization = form.manufacturerAuthorizationId.startsWith("legacy:");
      const payload = { ...form, categoryId: Number(form.categoryId), companyId: legacyAuthorization ? Number(form.manufacturerAuthorizationId.slice(7)) : form.companyId ? Number(form.companyId) : null, manufacturerAuthorizationId: legacyAuthorization ? null : Number(form.manufacturerAuthorizationId), productName: form.productName.trim(), description: form.description.trim(), ...(editing ? { addImages: images.map(item => item.data), removeImageIds } : { images: images.map(item => item.data) }) };
      if (editing) await updateProduct(id, payload); else await createProduct(payload);
      toast(`Product ${editing ? "updated" : "created"} successfully.`); navigate("/seller/products", { replace: true });
    } catch (error) { toast(apiMessage(error), "error"); } finally { setSaving(false); }
  };
  const change = (key, value) => { setForm((current) => ({ ...current, [key]: value })); setErrors((current) => ({ ...current, [key]: key === "description" && value.trim().length < 10 ? "Description must contain at least 10 characters." : value.trim().length < 2 ? "Enter at least 2 characters." : "" })); };

  if (loading) return <div className="space-y-4">{[1, 2, 3].map((item) => <div key={item} className="h-40 animate-pulse rounded-2xl bg-slate-200" />)}</div>;
  if (suspension) return <div className="mx-auto max-w-2xl rounded-3xl border border-red-200 bg-white p-8 shadow-sm"><span className="inline-flex rounded-full bg-red-50 px-3 py-1 text-xs font-black uppercase tracking-wide text-red-700">Suspended</span><h1 className="mt-4 text-2xl font-black">{suspension.productName} cannot be edited</h1><p className="mt-2 text-slate-600">This product was suspended by an administrator and is hidden from the catalogue.</p>{suspension.reason && <div className="mt-5 rounded-2xl bg-red-50 p-4"><p className="text-xs font-black uppercase tracking-wide text-red-700">Administrator reason</p><p className="mt-1 text-sm text-red-900">{suspension.reason}</p></div>}<Link to="/seller/products" className="mt-6 inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-3 text-sm font-bold text-white"><FiArrowLeft />Back to products</Link></div>;
  return <form onSubmit={submit} className="mx-auto max-w-5xl space-y-6">
    <div className="flex items-center gap-4"><Link to="/seller/products" className="grid size-10 place-items-center rounded-xl border bg-white"><FiArrowLeft /></Link><div><h1 className="text-3xl font-black">{editing ? "Edit Product" : "Add Product"}</h1><p className="text-sm text-slate-500">Select a category to load its required product fields.</p></div></div>
    <section className="rounded-2xl border bg-white p-6 shadow-sm"><h2 className="text-lg font-black">Basic Information</h2><div className="mt-5 grid gap-5 sm:grid-cols-2">
      <Field label="Category" error={errors.categoryId}><select value={form.categoryId} onChange={(event) => selectCategory(event.target.value)} className="input"><option value="">Select Category</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></Field>
      <Field label="Product Name" error={errors.productName}><input value={form.productName} onChange={(event) => change("productName", event.target.value)} className="input" /></Field>
      <Field label="Authorized Brand / Manufacturer" error={errors.manufacturerAuthorizationId}><select value={form.manufacturerAuthorizationId} onChange={(event) => { const value=event.target.value; if(value.startsWith("legacy:")){setForm(current=>({...current,manufacturerAuthorizationId:value,companyId:value.slice(7)}));}else{const brand=brands.find(item=>String(item.authorizationId)===value);setForm(current=>({...current,manufacturerAuthorizationId:value,companyId:brand?.companyId?String(brand.companyId):"",brand:brand?.brandName||""}));}setErrors(current=>({...current,manufacturerAuthorizationId:""})); }} className="input"><option value="">Select approved brand</option>{brands.map(item=><option key={item.authorizationId} value={item.authorizationId}>{item.brandName}{item.requestType==="External"?" Â· Licensed":""}</option>)}{form.manufacturerAuthorizationId.startsWith("legacy:")&&<option value={form.manufacturerAuthorizationId}>{form.brand} Â· existing product</option>}{editing&&form.manufacturerAuthorizationId&&!form.manufacturerAuthorizationId.startsWith("legacy:")&&!brands.some(item=>String(item.authorizationId)===form.manufacturerAuthorizationId)&&<option disabled value={form.manufacturerAuthorizationId}>{form.brand} Â· authorization needs renewal</option>}</select>{!brands.length&&<Link to="/seller/manufacturers" className="mt-2 inline-block text-xs font-bold text-teal-700 underline">Request brand authorization</Link>}</Field>
      <Field label="Stock Availability"><select value={form.availability} onChange={(event) => setForm(current=>({...current,availability:event.target.value}))} className="input"><option value="in_stock">In Stock</option><option value="low_stock">Low Stock</option><option value="out_of_stock">Out of Stock</option></select></Field>
      {editing && <Field label="Status"><select value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value })} className="input"><option value="active">Active</option><option value="draft">Draft</option><option value="inactive">Inactive</option></select></Field>}
      <div className="sm:col-span-2"><Field label="Product Description" error={errors.description}><textarea rows="5" value={form.description} onChange={(event) => change("description", event.target.value)} className="input" /></Field></div>
    </div></section>
    <DynamicProductFields fields={fields} values={form.attributes} errors={errors.attributes} onChange={(key, value) => { setForm((current) => ({ ...current, attributes: { ...current.attributes, [key]: value } })); setErrors((current) => ({ ...current, attributes: { ...current.attributes, [key]: "" } })); }} />
    <section className="grid gap-5 sm:grid-cols-2">
      <div className={`rounded-2xl border border-dashed bg-white p-6 text-center ${errors.image ? "border-red-400" : "border-slate-300"}`}>
        <FiImage className="mx-auto text-3xl text-slate-400" />
        <b className="mt-2 block">Product Photos <span className="text-red-600">*</span></b>
        <p className="mt-1 text-xs text-slate-500">Add up to {MAX_PRODUCT_IMAGES} PNG, JPEG or WebP photos - max 200 KB each</p>
        <label className="mt-4 inline-flex cursor-pointer items-center justify-center rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-teal-800">
          <FiImage className="mr-2" />Add photos ({visibleExistingImages.length + images.length}/{MAX_PRODUCT_IMAGES})
          <input type="file" multiple accept="image/png,image/jpeg,image/webp" onChange={event=>{selectImages(event.target.files);event.target.value=""}} className="sr-only" />
        </label>
        {(visibleExistingImages.length + images.length) > 0 && <>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {visibleExistingImages.map((item,index)=><figure key={`saved-${item.id ?? index}`} className="min-w-0"><div className="relative"><img src={item.imageUrl} alt={`Saved product photo ${index+1}`} className="h-24 w-full rounded-xl object-cover"/><button type="button" aria-label={`Remove saved photo ${index+1}`} title="Remove photo" onClick={()=>item.id && setRemovedImageIds(current=>[...current,item.id])} className="absolute -right-2 -top-2 grid size-7 place-items-center rounded-full bg-red-600 text-white shadow hover:bg-red-700"><FiX/></button></div><figcaption className="mt-1 text-[10px] text-slate-500">Saved {index+1}</figcaption></figure>)}
            {images.map((item,index)=><figure key={`${item.name}-${item.lastModified||index}`} className="min-w-0"><div className="relative"><img src={item.data} alt={`New product photo ${index+1}`} className="h-24 w-full rounded-xl object-cover"/><button type="button" aria-label={`Remove new photo ${index+1}`} title="Remove photo" onClick={()=>{const next=imagesRef.current.filter((_,imageIndex)=>imageIndex!==index);imagesRef.current=next;setImages(next)}} className="absolute -right-2 -top-2 grid size-7 place-items-center rounded-full bg-red-600 text-white shadow hover:bg-red-700"><FiX/></button></div><figcaption className="mt-1 text-[10px] text-teal-700">New {index+1}</figcaption></figure>)}
          </div>
          <div className="mt-3 flex justify-center gap-1.5" aria-label={`${visibleExistingImages.length + images.length} product photos selected`}>
            {Array.from({length:visibleExistingImages.length + images.length},(_,index)=><span key={index} className="size-1.5 rounded-full bg-teal-600" />)}
          </div>
        </>}
        {errors.image&&<p className="mt-2 text-xs text-red-600">{errors.image}</p>}
      </div>      <Upload icon={FiFileText} title="Datasheet" name={documentName} accept=".pdf" onChange={setDocumentName} />
    </section>
    <div className="flex justify-end"><button disabled={saving} className="flex items-center gap-2 rounded-xl bg-teal-700 px-6 py-3 font-bold text-white disabled:opacity-50"><FiSave />{saving ? "Saving..." : "Save Product"}</button></div>
  </form>;
}

function Field({ label, error, children }) { return <label className="block text-sm font-bold text-slate-700">{label}{children}{error && <span className="mt-1 block text-xs text-red-600">{error}</span>}</label>; }
function Upload({ icon: Icon, title, name, accept, onChange }) { return <label className="rounded-2xl border border-dashed bg-white p-6 text-center"><Icon className="mx-auto text-3xl text-slate-400" /><b className="mt-2 block">{title}</b><p className="mt-1 text-xs text-slate-400">Optional</p><input type="file" accept={accept} onChange={(event) => onChange(event.target.files?.[0]?.name || "")} className="mt-3 text-xs" />{name && <p className="mt-2 text-xs text-teal-700">{name}</p>}</label>; }
