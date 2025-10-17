import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.3';

const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};


const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
);

serve(async (req) => {

    if (req.method === 'OPTIONS') {
        return new Response('ok', { headers: corsHeaders });
    }

    try {
        const { order_id } = await req.json();

        if (!order_id) {
            return new Response(JSON.stringify({ error: 'order_id is required' }), { status: 400, headers: corsHeaders });
        }


        const { data: order, error: orderError } = await supabase
            .from('orders')
            .select('id, total, currency, client_id, order_items(name, quantity, total_price)')
            .eq('id', order_id)
            .single();

        if (orderError) throw new Error(orderError.message);
        
        if (!order) {
            return new Response(JSON.stringify({ error: `Order ${order_id} not found.` }), { status: 404, headers: corsHeaders });
        }


        const { data: client, error: clientError } = await supabase
            .from('clients')
            .select('email, full_name')
            .eq('id', order.client_id)
            .single();
            
        if (clientError) throw new Error(clientError.message);
        if (!client) {
            console.warn(`Client ID ${order.client_id} not found for order ${order_id}`);
            return new Response(JSON.stringify({ error: `Client not found for this order.` }), { status: 404, headers: corsHeaders });
        }

        const sendgridApi = Deno.env.get('SENDGRID_API_KEY')!;
        

        const itemsList = order.order_items.map(item => 
            `- ${item.name} (x${item.quantity}) - Total: ${item.total_price} ${order.currency}`
        ).join('\n');
        
        const emailContent = `
Olá ${client.full_name},
Seu pedido ${order.id} foi recebido com sucesso.

Detalhes do Pedido:
------------------------------------------
${itemsList}
------------------------------------------
Total Final: ${order.total} ${order.currency}

Obrigado por comprar em nossa loja!
        `;

        const body = {
            personalizations: [{ 
                to: [{ email: client.email }], 
                subject: `Confirmação do pedido ${order.id}` 
            }],
            from: { email: 'no-reply@seu-dominio.com', name: 'Sua Loja' },
            content: [{ type: 'text/plain', value: emailContent }]
        };

        const sendgridResponse = await fetch('https://api.sendgrid.com/v3/mail/send', {
            method: 'POST', 
            headers: { 
                'Authorization': `Bearer ${sendgridApi}`, 
                'Content-Type': 'application/json' 
            }, 
            body: JSON.stringify(body)
        });

        if (!sendgridResponse.ok) {
            const errorBody = await sendgridResponse.text();
            throw new Error(`SendGrid API failed: ${sendgridResponse.status} - ${errorBody}`);
        }

        return new Response(JSON.stringify({ status: 'ok', message: `Email sent to ${client.email}` }), { 
            status: 200, 
            headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        });

    } catch (err) {
        console.error("Function error:", err.message);
        return new Response(JSON.stringify({ error: err.message }), { 
            status: 500, 
            headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        });
    }
});