import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = "https://xplpfjtmjlkqlpsfwuei.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_R_S9Mq8WwrUsWKYqGu7Yig_IhZ7q0HR";

const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);

const rupiahSales = value =>
  new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0
  }).format(Number(value) || 0);

const salesFilterDate = document.getElementById("sales-filter-date");

function getLocalDateString(dateObj = new Date()) {
  return [
    dateObj.getFullYear(),
    String(dateObj.getMonth() + 1).padStart(2, "0"),
    String(dateObj.getDate()).padStart(2, "0")
  ].join("-");
}

function getDayRangeISO(dateStr) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const start = new Date(y, m - 1, d, 0, 0, 0, 0);
  const end = new Date(y, m - 1, d, 23, 59, 59, 999);
  return {
    startISO: start.toISOString(),
    endISO: end.toISOString()
  };
}

function escapeSales(value) {
  const element = document.createElement("span");
  element.textContent = String(value ?? "");
  return element.innerHTML;
}

async function renderSales() {
  const date = salesFilterDate?.value || getLocalDateString();
  const { startISO, endISO } = getDayRangeISO(date);

  const { data: productsData, error: prodError } = await supabase
    .from("product-lex-kopi")
    .select("id, name, cost_price");

  if (prodError) {
    console.error("Gagal memuat modal produk:", prodError);
  }

  const costById = new Map();
  const costByName = new Map();
  (productsData || []).forEach(prod => {
    const cost = Number(prod.cost_price) || 0;
    costById.set(prod.id, cost);
    costByName.set(String(prod.name || "").toLowerCase(), cost);
  });

  const { data: orders, error: orderError } = await supabase
    .from("orders")
    .select(`
      id,
      customer_name,
      order_type,
      table_number,
      total,
      status,
      created_at,
      order_items (
        product_id,
        product_name,
        quantity,
        subtotal
      )
    `)
    .neq("status", "cancelled")
    .gte("created_at", startISO)
    .lte("created_at", endISO)
    .order("created_at", { ascending: false });

  if (orderError) {
    console.error("Gagal memuat transaksi:", orderError);
    return;
  }

  const dailyOrders = orders || [];
  const totalSales = dailyOrders.reduce((sum, item) => sum + (Number(item.total) || 0), 0);

  let totalExpenses = 0;
  const autoExpenses = dailyOrders.map(order => {
    const items = Array.isArray(order.order_items) ? order.order_items : [];
    const orderCost = items.reduce((sum, item) => {
      const qty = Number(item.quantity) || 0;
      const unitCost =
        costById.get(item.product_id) ??
        costByName.get(String(item.product_name || "").toLowerCase()) ??
        0;
      return sum + unitCost * qty;
    }, 0);

    totalExpenses += orderCost;

    return {
      id: order.id,
      customerName: order.customer_name,
      createdAt: order.created_at,
      amount: orderCost,
      itemsCount: items.reduce((s, i) => s + (Number(i.quantity) || 0), 0)
    };
  });

  document.getElementById("sales-total").textContent = rupiahSales(totalSales);
  document.getElementById("expense-total").textContent = rupiahSales(totalExpenses);
  document.getElementById("sales-profit").textContent = rupiahSales(totalSales - totalExpenses);
  document.getElementById("sales-count").textContent = String(dailyOrders.length);

  document.getElementById("sales-history").innerHTML =
    dailyOrders.map(order => {
      const time = new Date(order.created_at).toLocaleTimeString("id-ID", {
        hour: "2-digit",
        minute: "2-digit"
      });
      const itemsText = Array.isArray(order.order_items) && order.order_items.length > 0
        ? order.order_items.map(it => `${it.product_name} (${it.quantity}x)`).join(", ")
        : "-";
      const jenisText = order.order_type === "dine_in"
        ? `Makan di tempat${order.table_number ? ` · ${order.table_number}` : ""}`
        : "Bungkus / Bawa pulang";

      const aksiHtml = order.status === "completed"
        ? "<span>Selesai</span>"
        : `<button type="button" data-complete-order="${escapeSales(order.id)}">Selesai</button>`;

      return `
        <tr>
          <td>${escapeSales(time)}</td>
          <td>
            <strong>${escapeSales(order.customer_name)}</strong> (#${escapeSales(order.id)})<br>
            <small>${escapeSales(itemsText)}</small>
          </td>
          <td>${escapeSales(jenisText)}</td>
          <td>${escapeSales(order.status)}</td>
          <td>${rupiahSales(order.total)}</td>
          <td>${aksiHtml}</td>
        </tr>
      `;
    }).join("") ||
    '<tr><td colspan="6">Belum ada penjualan pada tanggal ini.</td></tr>';

  document.getElementById("expense-history").innerHTML =
    autoExpenses.length > 0
      ? autoExpenses.map(exp => {
          const time = new Date(exp.createdAt).toLocaleTimeString("id-ID", {
            hour: "2-digit",
            minute: "2-digit"
          });
          return `
            <div class="expense-row">
              <span>
                Order #${escapeSales(exp.id)} — ${escapeSales(exp.customerName)} (${exp.itemsCount} item)
                <br><small>${escapeSales(time)}</small>
              </span>
              <span>${rupiahSales(exp.amount)}</span>
            </div>
          `;
        }).join("")
      : "<p>Belum ada pengeluaran otomatis pada tanggal ini.</p>";
}

if (salesFilterDate) {
  if (!salesFilterDate.value) {
    salesFilterDate.value = getLocalDateString();
  }
  salesFilterDate.addEventListener("change", renderSales);
}

window.refreshSalesReport = renderSales;
renderSales();

document.getElementById("sales-history")?.addEventListener("click", async event => {
  const button = event.target.closest("[data-complete-order]");
  if (!button) return;

  const orderId = Number(button.dataset.completeOrder);
  if (!orderId) return;

  button.disabled = true;
  button.textContent = "Menyimpan...";

  const { error } = await supabase
    .from("orders")
    .update({ status: "completed" })
    .eq("id", orderId);

  if (error) {
    console.error("Gagal mengonfirmasi pesanan:", error);
    alert("Gagal mengubah status pesanan: " + error.message);
    button.disabled = false;
    button.textContent = "Selesai";
    return;
  }

  await renderSales();
});
