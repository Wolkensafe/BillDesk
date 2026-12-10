import React, { useEffect, useState } from 'react';
import { createClient } from '../utils/supabase/client';

export default function Products() {
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    const fetchProducts = async () => {
      try {
        const supabase = createClient();
        const { data, error } = await supabase.from('products').select('*');
        if (error) throw error;
        setProducts(data);
      } catch (err) {
        console.error('Failed to load products', err);
        setError(err.message || 'Unexpected error');
      } finally {
        setLoading(false);
      }
    };
    fetchProducts();
  }, []);

  if (loading) return <div className="p-4">Loading products…</div>;
  if (error) return <div className="p-4 text-red-600">Error: {error}</div>;

  return (
    <div className="p-4">
      <h1 className="text-2xl font-bold mb-4">Products</h1>
      {products.length === 0 ? (
        <p>No products found.</p>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {products.map((p) => (
            <li key={p.product_id} className="border rounded p-3 shadow-sm">
              <h2 className="font-semibold text-lg">{p.name}</h2>
              <p>ID: {p.product_id}</p>
              <p>Unit: {p.unit}</p>
              <p>Price: ₹{p.price}</p>
              <p>Stock: {p.stock_qty}</p>
              <p>GST: {p.gst_rate}%</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
