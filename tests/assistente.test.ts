import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { InterpretacaoVoz, InterpretadorVoz } from '../src/application/portas.js'
import { FRASES, fraseSegura } from '../src/application/ServicoAssistente.js'
import { interpretarPorRegras, limparDestino } from '../src/infrastructure/ia/interpretadorRegras.js'
import { criarApiDeTeste, esperar } from './ajuda.js'

describe('interpretador por palavras-chave (plano B)', () => {
  it('entende pedido de destino e tira o "me leva para"', () => {
    expect(interpretarPorRegras('Me leva para o Marco Zero')).toMatchObject({
      intencao: 'IR_PARA_DESTINO',
      destino: 'marco zero',
      resposta: null,
    })
    expect(limparDestino('quero ir pro Parque da Jaqueira, por favor')).toBe('parque da jaqueira')
    expect(limparDestino('Alto da Sé')).toBe('alto da se')
  })

  it('entende outros jeitos de pedir destino', () => {
    const casos: [string, string][] = [
      ['leva eu no marco zero', 'marco zero'],
      ['quero ir pro shopping recife', 'shopping recife'],
      ['vou para o aeroporto', 'aeroporto'],
      ['tô indo pra UFPE', 'ufpe'],
      ['como faço pra chegar no Cais do Sertão?', 'cais do sertao'],
      ['me mostra o caminho até a Arena de Pernambuco', 'arena de pernambuco'],
      ['bom dia, me leva pra Jaqueira', 'jaqueira'],
      ['traçar rota para o Porto Digital', 'porto digital'],
    ]
    for (const [fala, destino] of casos) {
      expect(interpretarPorRegras(fala), fala).toMatchObject({ intencao: 'IR_PARA_DESTINO', destino })
    }
  })

  it('corta o resto da frase depois do lugar', () => {
    expect(limparDestino('vou para o aeroporto mas preciso carregar antes')).toBe('aeroporto')
    expect(limparDestino('me leva pro marco zero passando num posto')).toBe('marco zero')
    expect(limparDestino('quero ir pra boa viagem e preciso recarregar')).toBe('boa viagem')
  })

  it('destino com pedido de posto: vai para o destino; se o lugar não existir, recomenda posto', () => {
    expect(interpretarPorRegras('vou para o aeroporto mas preciso carregar antes')).toMatchObject({
      intencao: 'IR_PARA_DESTINO',
      destino: 'aeroporto',
      seNaoAchar: 'RECOMENDAR_POSTO',
    })
  })

  it('sem jeito de pedir destino nem posto: se o lugar não existir, é outro assunto', () => {
    expect(interpretarPorRegras('me conta uma piada')).toMatchObject({ seNaoAchar: 'FORA_DO_ESCOPO' })
    expect(interpretarPorRegras('me leva pra casa da vovó')).toMatchObject({ seNaoAchar: 'DESTINO_NAO_ENCONTRADO' })
  })

  it('entende pedido de posto', () => {
    for (const fala of ['preciso carregar o carro', 'bateria baixa', 'onde tem um posto de recarga?']) {
      expect(interpretarPorRegras(fala).intencao).toBe('RECOMENDAR_POSTO')
    }
  })

  it('fala vazia: não entendi', () => {
    expect(interpretarPorRegras('   ').intencao).toBe('NAO_ENTENDI')
  })
})

describe('fraseSegura', () => {
  it('aceita frase curta sem números', () => {
    expect(fraseSegura('Só ajudo com rotas e postos de recarga.', 'padrão')).toBe('Só ajudo com rotas e postos de recarga.')
  })

  it('troca pela padrão quando tem número, link ou é longa demais', () => {
    expect(fraseSegura('O posto fica a 5 minutos.', 'padrão')).toBe('padrão')
    expect(fraseSegura('Veja em https://exemplo.com', 'padrão')).toBe('padrão')
    expect(fraseSegura('a'.repeat(200), 'padrão')).toBe('padrão')
    expect(fraseSegura(null, 'padrão')).toBe('padrão')
  })
})

describe('POST /assistente/interpretar sem chave (palavras-chave)', () => {
  let t: Awaited<ReturnType<typeof criarApiDeTeste>>
  beforeAll(async () => {
    t = await criarApiDeTeste()
  })
  afterAll(() => t.fechar())

  const falar = (texto: string) => t.api.post('/api/v1/assistente/interpretar').send({ texto })

  it('destino falado vira um lugar do cadastro', async () => {
    const r = await falar('me leva para o parque jaqueira')
    expect(r.status).toBe(200)
    expect(r.body).toMatchObject({ intencao: 'IR_PARA_DESTINO', fonte: 'REGRAS' })
    expect(r.body.destinos[0].nome).toBe('Parque da Jaqueira')
    expect(r.body.resposta).toBe(FRASES.destino('Parque da Jaqueira'))
  })

  it('pedido de posto', async () => {
    const r = await falar('minha bateria tá acabando, onde eu carrego?')
    expect(r.body).toMatchObject({ intencao: 'RECOMENDAR_POSTO', destinos: [], resposta: FRASES.postos })
  })

  it('pediu destino que não existe: não encontrei, com frase para falar', async () => {
    const r = await falar('me leva pra casa da vovó')
    expect(r.body).toMatchObject({ intencao: 'NAO_ENTENDI', resposta: FRASES.destinoNaoEncontrado })
  })

  it('outro assunto: avisa que só ajuda com rotas e postos', async () => {
    for (const fala of ['qual a capital da França', 'qual vai ser a previsão do tempo amanhã', 'me conta uma piada', 'bom dia']) {
      const r = await falar(fala)
      expect(r.body, fala).toMatchObject({ intencao: 'FORA_DO_ESCOPO', resposta: FRASES.foraDoEscopo })
    }
  })

  it('frases que falharam no teste real agora acham o lugar certo', async () => {
    const casos: [string, string][] = [
      ['quero ir pro shopping recife', 'Shopping Recife'],
      ['leva eu no marco zero', 'Marco Zero'],
      ['vou para o aeroporto mas preciso carregar antes', 'Aeroporto do Recife'],
      ['me leva pro recife antigo', 'Marco Zero'],
      ['quero ir na rodoviária', 'Rodoviária do Recife (TIP)'],
    ]
    for (const [fala, nome] of casos) {
      const r = await falar(fala)
      expect(r.body, fala).toMatchObject({ intencao: 'IR_PARA_DESTINO' })
      expect(r.body.destinos[0].nome, fala).toBe(nome)
    }
  })

  it('pediu posto junto com destino que não existe: recomenda posto', async () => {
    const r = await falar('vou pra casa da minha mãe, preciso carregar')
    expect(r.body).toMatchObject({ intencao: 'RECOMENDAR_POSTO', resposta: FRASES.postos })
  })

  it('texto vazio: 400', async () => {
    expect((await falar('')).status).toBe(400)
  })
})

describe('POST /assistente/interpretar com IA', () => {
  function iaFalsa(responder: (texto: string) => Promise<InterpretacaoVoz>) {
    const recebidos: unknown[][] = []
    const interpretador: InterpretadorVoz = {
      disponivel: true,
      interpretar: async (...args) => {
        recebidos.push(args)
        return responder(args[0])
      },
    }
    return { interpretador, recebidos }
  }

  async function falarCom(interpretador: InterpretadorVoz, texto: string) {
    const t = await criarApiDeTeste({ interpretador })
    const inicio = Date.now()
    const r = await t.api.post('/api/v1/assistente/interpretar').send({ texto })
    const duracao = Date.now() - inicio
    await t.fechar()
    return { r, duracao }
  }

  it('fora do assunto: usa a frase da IA quando é segura', async () => {
    const { interpretador, recebidos } = iaFalsa(async () => ({
      intencao: 'FORA_DO_ESCOPO',
      destino: null,
      resposta: 'Desculpe, só ajudo com rotas e postos de recarga.',
    }))
    const { r } = await falarCom(interpretador, 'me conta uma piada')
    expect(r.body).toMatchObject({
      intencao: 'FORA_DO_ESCOPO',
      fonte: 'IA',
      resposta: 'Desculpe, só ajudo com rotas e postos de recarga.',
    })
    // Só o texto falado vai para a IA (o segundo argumento é o sinal de cancelamento).
    expect(recebidos[0][0]).toBe('me conta uma piada')
    expect(recebidos[0]).toHaveLength(2)
  })

  it('frase da IA com número inventado é trocada pela padrão', async () => {
    const { interpretador } = iaFalsa(async () => ({
      intencao: 'FORA_DO_ESCOPO',
      destino: null,
      resposta: 'O posto mais perto fica a 3 km.',
    }))
    const { r } = await falarCom(interpretador, 'quanto custa a recarga')
    expect(r.body.resposta).toBe(FRASES.foraDoEscopo)
  })

  it('destino entendido pela IA é procurado no cadastro', async () => {
    const { interpretador } = iaFalsa(async () => ({ intencao: 'IR_PARA_DESTINO', destino: 'Alto da Sé', resposta: 'Ok' }))
    const { r } = await falarCom(interpretador, 'alto da ce em olinda')
    expect(r.body.destinos[0].nome).toBe('Alto da Sé')
  })

  it('destino que não existe no cadastro não vira rota', async () => {
    const { interpretador } = iaFalsa(async () => ({ intencao: 'IR_PARA_DESTINO', destino: 'Torre Eiffel', resposta: 'Ok' }))
    const { r } = await falarCom(interpretador, 'me leva para a torre eiffel')
    expect(r.body).toMatchObject({ intencao: 'NAO_ENTENDI', destinos: [] })
  })

  it('IA fora do ar: usa as palavras-chave', async () => {
    const { interpretador } = iaFalsa(async () => {
      throw new Error('fora do ar')
    })
    const { r } = await falarCom(interpretador, 'preciso carregar')
    expect(r.body).toMatchObject({ intencao: 'RECOMENDAR_POSTO', fonte: 'REGRAS' })
  })

  it('IA demorando mais de 4 s: usa as palavras-chave', async () => {
    const { interpretador } = iaFalsa(async () => {
      await esperar(8000)
      return { intencao: 'NAO_ENTENDI', destino: null, resposta: null }
    })
    const { r, duracao } = await falarCom(interpretador, 'me leva para o marco zero')
    expect(r.body).toMatchObject({ intencao: 'IR_PARA_DESTINO', fonte: 'REGRAS' })
    expect(duracao).toBeLessThan(5000)
  })
})
