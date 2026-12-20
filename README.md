# Finanças 2027

Abra index.html com os arquivos JS na mesma pasta ou sirva a pasta por HTTPS. A instalação offline depende da primeira visita à versão publicada.

## Acesso

Entre com e-mail e senha do Supabase ou use Criar conta. Confirme o e-mail se solicitado. O primeiro acesso requer internet. A sessão fica no navegador para uso offline. Use Ajustes → Sair ao terminar em um aparelho compartilhado. A trava por senha é opcional e separada do login. Os registros locais não são criptografados.

Se havia uma sessão identificada na atualização, a conta herda o armazenamento anterior. Sem sessão identificada, use Recuperar dados locais anteriores antes de entrar. Depois importe o arquivo em Ajustes na conta correta. A cópia antiga sem vínculo permanece no navegador. Exporte um backup antes de limpar dados do site.

## Planejamento

O disponível desconta saídas pendentes até o fim do mês e inclui atrasos. Recebimentos previstos entram só na projeção. Use Pagar ou Receber para registrar em Contas na data de hoje. Não lance o mesmo pagamento manualmente. As séries são mensais e finitas, com até 360 vencimentos. As metas pessoais usam progresso manual. Orçamentos incluem os custos de alimentação e transporte registrados na diária.

Em Ajustes estão a lixeira, os valores anteriores às edições e até três versões locais baixáveis, conforme o espaço disponível. Importar combina dados e mantém exclusões. Use a lixeira para recuperar operações.

## Verificação

Execute node --test financas.test.js. Antes de liberar para vários usuários, valide as políticas de acesso da tabela financas no Supabase com duas contas de teste. A tabela deve restringir leitura, inclusão e atualização ao próprio user_id, com chave única por usuário e coluna atualizado_em. O aplicativo tenta novamente quando uma alteração simultânea impede a gravação. Evite editar a mesma operação em dois aparelhos offline.
