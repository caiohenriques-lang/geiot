# Portal GEIOT

Portal da Gerência de Integração da Operação de Tráfego da BHTRANS.

## Configuração

1. Execute `supabase/001_portal.sql` uma vez no SQL Editor do projeto Supabase.
2. No projeto Vercel, conecte o repositório, use o diretório raiz e selecione o preset **Other**. O `vercel.json` aponta a publicação estática para `public` e define a função em `api`.
3. Configure estas variáveis no ambiente Vercel antes de publicar:

   | Variável | Valor |
   | --- | --- |
   | `SUPABASE_URL` | URL do projeto Supabase |
   | `SUPABASE_SECRET_KEY` | Chave de servidor `sb_secret_…` do projeto |
   | `GEIOT_PASSWORD` | Senha compartilhada definida para a gestão |
   | `GEIOT_SESSION_SECRET` | Segredo aleatório de sessão com 32 bytes ou mais |

   Como alternativa à chave moderna, use a chave JWT legada em `SUPABASE_SERVICE_ROLE_KEY`. Se as duas variáveis estiverem presentes, a API usa `SUPABASE_SECRET_KEY`.

   Gere o segredo com `openssl rand -hex 32`. Use as variáveis também no ambiente Preview para validar o portal em ambiente de teste, preferencialmente com uma base de teste.

## Importação

O portal lê o XLS original no navegador e transmite as 19 colunas em lotes para a API autenticada. A data e a hora informadas são as da geração da exportação, em Belo Horizonte. O intervalo de criação do relatório identifica o período pesquisado. O OID identifica a ocorrência em todos os arquivos.

A prévia mostra cadastros, alterações, transições de status e divergências. Uma exportação antiga pode trazer OIDs novos. Para OIDs já existentes, prevalece a exportação mais recente. Um conflito de conteúdo no mesmo instante de exportação exige conferência antes de confirmar. A confirmação é transacional e os OIDs ausentes do arquivo permanecem na base.

A consulta pública retorna o total, a data da última importação e uma projeção das 25 ocorrências mais recentes. A projeção atual inclui número, data de criação, status, tipo, usuário criador e acionador. Descrições, históricos e demais campos ficam na base restrita. Os campos públicos são definidos pela ação `painel` da função SQL.

## Versão 0.1.3

Ícone GEIOT para a tela inicial em Android e iOS.

## Versão 0.1.2

Logo GEIOT no cabeçalho e favicon.

## Versão 0.1.1

Compatibilidade com a chave secreta do Supabase e diagnóstico da conexão na Vercel.

## Versão 0.1.0

Painel inicial e gestão de importações. O layout usa o cabeçalho institucional, timbre BHTRANS, navegação e crédito autoral do GEAPI FE como referência. Os filtros específicos serão inseridos após a definição dos indicadores.

SheetJS Community Edition 0.20.3 (Apache-2.0), distribuído em `public/vendor`.
