# Backend E‑Commerce com Supabase — Implementação e Documentação

Este documento descreve o desenvolvimento e as **decisões técnicas** na implementação de um backend para um sistema de e‑commerce utilizando **Supabase**.

---

## 1) Estrutura do Banco de Dados — Decisões de Modelagem
A modelagem foi pensada para refletir entidades clássicas de e‑commerce (Clientes, Produtos, Pedidos e Itens de Pedido) com separação de responsabilidades e integridade referencial.

### Principais tabelas
- **clients** — vincula o cliente ao `auth.uid()` do Supabase Auth. Isso permite integrar autenticação diretamente ao controle de acesso via RLS. Campos adicionais armazenam dados de contato e histórico de criação.
- **products** — contém catálogo de produtos com preço, estoque e metadados (permitindo extensões futuras, como categorias ou tags). A escolha por `numeric(10,2)` garante precisão em cálculos monetários.
- **orders** — representa pedidos. Contém `status` como ENUM para maior consistência e controle transacional.
- **order_items** — tabela filha que relaciona produtos a pedidos, armazenando preços unitários e totais. O cálculo do total é automatizado via função SQL.
- **payments** — estrutura simples para registrar pagamentos e permitir futuras integrações com gateways externos.

---

## 2) Segurança — Row Level Security (RLS)
A segurança de acesso foi implementada com **RLS**, garantindo que cada usuário acesse apenas seus próprios registros.

### Decisões:
- RLS habilitado em `clients`, `orders` e `order_items`.
- Políticas personalizadas utilizam `auth.uid()` para vincular dados ao usuário autenticado.
- Produtos são públicos para leitura (qualquer cliente pode ver o catálogo), mas restritos a administradores para escrita.
- A verificação de administradores é feita via claims JWT, permitindo diferenciação de papéis (usuário comum x admin).

Essas políticas reforçam o princípio do **mínimo privilégio**, fundamental em sistemas multiusuário.

---

## 3) Automação — Funções e Triggers
Foram criadas funções SQL para automatizar operações comuns e evitar inconsistências:

### `calculate_order_total(order_id)`
- Soma os valores de `order_items` e atualiza o campo `total` do pedido.
- É chamada automaticamente por triggers em `INSERT`, `UPDATE` e `DELETE`.
- Decisão: centralizar a lógica de cálculo no banco para evitar dependência do front-end.

### `update_order_status(order_id, status)`
- Atualiza o status e o timestamp do pedido.
- Mantém a coerência do fluxo de estados, podendo ser expandida com validações de transição (ex: não permitir voltar de `completed` para `pending`).

---

## 4) Views — Consultas Otimizadas
As views simplificam relatórios e consultas frequentes:
- **orders_summary**: junta dados de cliente e pedido para dashboards.
- **products_low_stock**: auxilia na gestão de inventário com filtros automáticos de baixo estoque.

Essas views melhoram performance e reduzem complexidade de queries no front-end.

---

## 5) Edge Functions — Automação de Tarefas
As Edge Functions foram projetadas para processar lógica fora do cliente, com segurança e escalabilidade.

### `sendConfirmationEmail.ts`
- Envia e-mail de confirmação ao cliente após criação do pedido.
- Busca dados no banco via Supabase SDK e utiliza SendGrid (ou outro provedor SMTP) para envio.
- Decisão: manter lógica de e-mail no backend garante sigilo da Service Role Key e evita exposição de APIs externas no cliente.

### `exportOrderCsv.ts`
- Gera e retorna um CSV com os itens de um pedido específico.
- Útil para exportações, relatórios ou integrações com ERP.
- Implementado em tempo real com stream de resposta HTTP e cabeçalhos adequados (`Content-Disposition`).

---

## 6) Boas Práticas Adotadas
1. **Service Role Key restrita ao backend** — nunca exposta ao front-end.
2. **Policies testadas em ambiente isolado** para evitar acessos indevidos.
3. **Funções e triggers centralizadas** — padronizam regras de negócio e reduzem redundância.
4. **Enum e constraints** — aumentam a integridade e reduzem erros lógicos.
5. **Uso de JSONB** em campos flexíveis — permite evolução do schema sem migrações críticas.

---

## 7) Fluxo de Operação
1. Usuário autentica via Supabase Auth → cria registro em `clients`.
2. Front-end lista produtos (sem restrições de leitura).
3. Usuário cria pedido → insere itens → trigger calcula total.
4. Edge Function envia e-mail de confirmação.
5. Caso de uso futuro: webhook de pagamento → `update_order_status`.

