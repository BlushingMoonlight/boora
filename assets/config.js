// Toada — a configuração do app (DEC-128). No repositório, vazia: o endereço da API nunca fica escrito aqui (o
// repositório é público). A Action "Publicar o site" (.github/workflows/publicar-site.yml) troca esta linha, na
// publicação, pelo endereço do segredo N8N_URL. Sem endereço (protótipo, teste local), o app não chama a API.
window.TOADA_CONFIG = Object.freeze({ api: '' });
