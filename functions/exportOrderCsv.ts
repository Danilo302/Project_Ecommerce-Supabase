import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.3';

const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
);

serve(async (req) => {
    try {
        const url = new URL(req.url);
        const order_id = url.searchParams.get('order_id');

        if (!order_id) {
            return new Response(JSON.stringify({ error: 'order_id is required in query parameters' }), { 
                status: 400, 
                headers: { 'Content-Type': 'application/json' } 
            });
        }

        const { data: order, error: orderError } = await supabase
            .from('orders')
            .select('id, created_at, total, status, client_id, order_items(name, quantity, unit_price, total_price)')
            .eq('id', order_id)
            .single();

        if (orderError) throw new Error(orderError.message);
        
        if (!order) {
            return new Response(JSON.stringify({ error: `Order ${order_id} not found.` }), { 
                status: 404, 
                headers: { 'Content-Type': 'application/json' } 
            });
        }

        let csvContent = "Pedido ID,Data,Total Pedido,Status,Cliente ID,Item,Quantidade,Preço Unitário,Total Item\n";

        const { order_items } = order;

        if (order_items && order_items.length > 0) {
            for (const item of order_items) {

                const row = [
                    `"${order.id}"`,
                    `"${order.created_at}"`,
                    `"${order.total}"`,
                    `"${order.status}"`,
                    `"${order.client_id}"`,
                    `"${item.name}"`,
                    item.quantity,
                    item.unit_price,
                    item.total_price
                ].join(',');
                csvContent += row + '\n';
            }
        } else {
             const emptyRow = [
                `"${order.id}"`,
                `"${order.created_at}"`,
                `"${order.total}"`,
                `"${order.status}"`,
                `"${order.client_id}"`,
                "N/A", 0, 0, 0
            ].join(',');
             csvContent += emptyRow + '\n';
        }


        return new Response(csvContent, {
            status: 200,
            headers: {

                'Content-Type': 'text/csv',
                'Content-Disposition': `attachment; filename="pedido_${order_id}.csv"`,
            },
        });

    } catch (err) {
        console.error("Function error:", err.message);
        return new Response(JSON.stringify({ error: err.message }), { 
            status: 500, 
            headers: { 'Content-Type': 'application/json' } 
        });
    }
});