# Barbearia Navalha — Agendamento em produção

Site estático (GitHub Pages) + banco de dados real (Supabase, com login de cliente por código no e-mail) + confirmação automática (EmailJS).

> Os nomes dos menus do Supabase, do EmailJS e do GitHub podem mudar um pouco com o tempo; se algum não bater, procure o item de nome parecido.

```
navalha-producao/
├── index.html          página (agendamento, Meus horários em #conta, painel da barbearia em #painel)
├── style.css           identidade visual retrô
├── script.js           lógica — as chaves ficam no BLOCO DO TOPO
├── avatares.js         retratos ilustrados dos barbeiros
├── schema.sql          banco de dados (colar no SQL Editor do Supabase)
├── email-template.html template do e-mail (colar no EmailJS)
└── README.md
```

---

## Etapa 1 — Supabase (banco de dados)

1. Crie uma conta em supabase.com e um **New project** (guarde a senha do banco).
2. Abra **SQL Editor → New query**, cole o conteúdo de `schema.sql` e clique em **Run**.
   Pode rodar mais de uma vez sem problema.
3. Crie **uma única conta da barbearia** (para o painel): **Authentication → Users → Add user → Create new user**
   (e-mail + senha; marque "Auto Confirm User" se aparecer). Não precisa ser de um barbeiro: é o login da loja.
   Os 3 barbeiros **não** precisam de conta. **Clientes** também não criam nada à mão: a conta nasce sozinha no primeiro login por código.
4. Libere esse e-mail no painel: no SQL Editor rode
   ```sql
   insert into public.barbeiros_admin (email) values ('pirox.melo@gmail.com');
   ```
   (use exatamente o e-mail do passo 3). Só e-mails nesta lista veem e cancelam **todos** os agendamentos.
5. **Mantenha o cadastro aberto** em **Authentication → Sign In / Providers → Email** ("Allow new users to sign up" ligado),
   porque é assim que o cliente cria a conta ao pedir o primeiro código. Deixe "Confirm email" ligado.
6. Pegue as chaves em **Project Settings → API**: `Project URL` e a chave **anon / public**.
   Nunca use a `service_role` no site.

### Login do cliente por código (obrigatório configurar o e-mail)
O cliente clica em **Entrar**, digita o e-mail e recebe um **código numérico** (6 dígitos por padrão, vale 1 hora, novo pedido a cada 60 s).
Sem senha. Para esse e-mail chegar de verdade você precisa de **dois ajustes no Supabase**:

1. **SMTP próprio (obrigatório).** O envio padrão do Supabase só entrega para e-mails da *sua equipe* no projeto e tem limite de ~2 e-mails por hora:
   clientes reais não receberiam nada. Vá em **Authentication → Emails → SMTP Settings → Enable custom SMTP** e informe um provedor
   (Resend, Brevo, Gmail com senha de app, Amazon SES etc.: host, porta, usuário, senha, e-mail remetente). Depois, em **Authentication → Rate Limits**,
   ajuste o limite de e-mails por hora (o padrão com SMTP próprio é 30/h). Isto é **independente do EmailJS**: o EmailJS continua só para a confirmação do agendamento.
2. **Os modelos de e-mail precisam mostrar o código.** Em **Authentication → Emails → Templates**, edite **Magic Link** *e* **Confirm signup**
   (o primeiro acesso usa o segundo) e coloque a variável `{{ .Token }}` no texto, por exemplo:
   ```html
   <h2>Seu código da Barbearia Navalha</h2>
   <p>Digite este código no site para entrar:</p>
   <p style="font-size:28px;letter-spacing:6px"><b>{{ .Token }}</b></p>
   <p>Se não foi você, ignore este e-mail.</p>
   ```
   Sem `{{ .Token }}` o cliente receberia um link em vez do código, e o site não aceita link. (Em projetos novos, o Supabase só libera a edição dos modelos depois de ligar o SMTP próprio.)

Se o código tiver outro tamanho no seu projeto (Authentication → Sign In / Providers → Email → *Email OTP Length*), o site aceita de 6 a 10 dígitos.

### O que o banco garante
| Regra | Como funciona |
|---|---|
| **Sem duplicidade** | Um *trigger* antes do `INSERT` compara `horarios_ocupados` com os agendamentos do mesmo barbeiro e da mesma data. Se houver bloco em comum, o registro é recusado com o erro `HORARIO_OCUPADO` (código `23505`). |
| **Disputa no mesmo segundo** | O trigger trava (`pg_advisory_xact_lock`) por barbeiro + data. O segundo cliente espera o primeiro terminar, enxerga o horário já ocupado e é bloqueado. |
| **60 minutos** | O banco calcula `horarios_ocupados` sozinho: `['14:00','14:30']`. O que o site mandar nesse campo é ignorado. |
| **Dados inválidos** | Rejeita fora de 09:00–18:00, minutos diferentes de :00/:30, domingos, datas passadas, mais de 60 dias à frente e dia de folga do barbeiro. |
| **Anti-abuso** | Máximo de 5 agendamentos futuros por e-mail (`LIMITE_EMAIL`). |
| **Privacidade** | Visitantes anônimos só **inserem** e consultam a view `horarios_ocupados_publico` (barbeiro, data e horários — sem nome, e-mail ou telefone). |
| **Cliente logado** | Vê e cancela **só os próprios** agendamentos (o e-mail vem do token já verificado pelo código, não dá para fingir outro) e **só os que ainda não começaram**. |
| **Conta da barbearia** | O e-mail cadastrado em `barbeiros_admin` lista e cancela todos os agendamentos, no painel. |

---

## Etapa 2 — EmailJS (confirmação por e-mail)

1. Crie conta em emailjs.com.
2. **Email Services → Add New Service** (Gmail, Outlook etc.) e conecte o e-mail remetente.
   Anote o **Service ID**.
3. **Email Templates → Create New Template**:
   - Subject: `Horário marcado na Barbearia Navalha, {{to_name}}!`
   - To Email: `{{to_email}}`
   - From Name: `Barbearia Navalha`
   - Conteúdo: abra o editor de código/HTML e cole o conteúdo de `email-template.html`.
   Anote o **Template ID**.
4. **Account → General**: copie a **Public Key**.
5. O envio só acontece **depois** que o banco confirma o agendamento. Se o e-mail falhar, o horário
   continua reservado e o cliente vê um aviso com o código.

---

## Etapa 3 — Configurar e publicar no GitHub Pages

1. Abra `script.js` e preencha o bloco do topo:
   ```js
   const SUPABASE_URL        = 'https://xxxx.supabase.co';
   const SUPABASE_ANON_KEY   = 'eyJ...';
   const EMAILJS_PUBLIC_KEY  = '...';
   const EMAILJS_SERVICE_ID  = 'service_...';
   const EMAILJS_TEMPLATE_ID = 'template_...';
   ```
   Opcional: `LINK_INICIO` (endereço da sua página de apresentação) mostra o link "← Voltar ao início".
2. Crie um repositório no GitHub e envie os arquivos `index.html`, `style.css`, `script.js` e `avatares.js`
   na raiz. (`schema.sql`, `email-template.html` e `README.md` são só para você — pode deixar fora do repositório.)
3. **Settings → Pages → Build and deployment**: Source = *Deploy from a branch*, branch `main`, pasta `/ (root)`.
4. O site abre em `https://SEU-USUARIO.github.io/NOME-DO-REPOSITORIO/`.
   O painel da barbearia fica em `.../#painel` (link "Área da barbearia" no rodapé) e os horários do cliente em `.../#conta`.
5. Em **Authentication → URL Configuration**, ponha o endereço do site em *Site URL* (o código não depende dele, mas evita avisos).

### Teste final (5 minutos)
1. Faça um agendamento de **Corte de Cabelo e Barba** às 14:00 e confira: o e-mail chega, e 13:30, 14:00 e 14:30 ficam indisponíveis para esse barbeiro.
2. Abra o site em duas janelas, escolha o **mesmo** horário nas duas e confirme quase juntas: a segunda deve mostrar
   *"Ops! Alguém acabou de reservar esse horário. Escolha outro horário disponível."*
3. Clique em **Entrar**, use o seu e-mail, digite o código recebido: você cai em **Meus horários**, com o agendamento do passo 1. Cancele (há dupla confirmação) e o horário volta a ficar livre.
4. Marque outro horário já logado: e-mail (e nome, se já conhecido) vêm preenchidos e travados, e o modal final leva a **Meus horários**. Sem login, o modal pede para fazer login.
5. Entre em `#painel` com a conta da barbearia (e-mail + senha), veja todos os agendamentos do dia e cancele um.

---

## Decisões e limites que você precisa conhecer

- **Coluna `profissional` (extra):** não estava na sua lista de colunas, mas sem ela o sistema perderia os 3 barbeiros.
  A trava de conflito vale por barbeiro: José e Marcelo podem ter clientes no mesmo horário.
- **Dois tipos de acesso:** clientes entram por código no e-mail (conta criada automaticamente) e a barbearia entra por e-mail + senha
  (uma conta só, listada em `barbeiros_admin`). Cliente que abre `#painel` é barrado sem ser deslogado.
- **Agendar sem login continua permitido** (o e-mail digitado recebe a confirmação). Para ver depois, a pessoa entra com o mesmo e-mail.
  Quem agenda deslogado com o e-mail de outra pessoa só cria um horário para ela; não consegue ver nada dela.
- **Nome da conta:** guardado no perfil do cliente (`user_metadata.nome`) após o primeiro agendamento logado; antes disso usamos o nome do último agendamento.
- **Limites de e-mail do código:** dependem do seu SMTP e do *Rate Limits* do Supabase. Se o cliente ver "aguarde 1 minuto", é a proteção de 60 s entre pedidos.
- **Chaves públicas:** a `anon key` do Supabase e a Public Key do EmailJS ficam visíveis no navegador; isso é normal.
  Como qualquer visitante pode disparar o template do EmailJS, ative as restrições de segurança/domínio do EmailJS
  disponíveis no seu plano e acompanhe o consumo (o plano gratuito tem limite mensal de envios).
  O caminho mais robusto no futuro é enviar o e-mail pelo servidor (Edge Function do Supabase).
- **View pública:** o Supabase pode exibir o alerta "Security Definer View" para `horarios_ocupados_publico`.
  É intencional: a view expõe só barbeiro, data e horários.
- **LGPD:** o site coleta nome, e-mail e telefone. Informe a finalidade (agendamento e confirmação) e tenha um contato
  para pedidos de exclusão.
- **Atualização "em tempo real":** a agenda é reconsultada a cada 10 s e ao voltar para a aba; a palavra final é sempre
  do banco, no momento de confirmar.
- Fuso horário: "hoje" e "horário que já passou" são validados no banco pelo horário de Brasília.
