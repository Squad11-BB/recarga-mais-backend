// Postos simulados por todo o Nordeste, para viagens de longo alcance.
// Este arquivo é igual a recarga-mais-frontend/src/services/mock/nordeste.ts: mantenha os dois iguais
// (só a linha do import muda).
//
// Os postos são FICTÍCIOS e as coordenadas são aproximadas (centro do bairro ou da cidade).
// Desenho: paradas de rodovia a cada 40–110 km nos principais corredores (BR-101, BR-116,
// BR-232, BR-230, BR-304, BR-222/343/316/135, BR-428, BR-324, BR-242), com carregador rápido
// CCS2 e CHAdeMO, para qualquer carro da lista conseguir viajar; hubs rápidos nas capitais e
// cidades grandes; e postos urbanos (AC ou rápido médio).

import type { TipoConector } from '../../domain/contratos.js'

type Perfil = 'CORREDOR' | 'HUB' | 'RAPIDO' | 'AC'
type Situacao = 'LIVRE' | 'OCUPADO' | 'EM_FILA' | 'MANUTENCAO'

export interface PostoRegional {
  /** Identificador estável (o servidor simulado usa como id; o banco usa o nome para não duplicar). */
  chave: string
  nome: string
  endereco: string
  lat: number
  lng: number
  tempoMedio: number
  conectores: [TipoConector, number, boolean][]
  /** Situação, fila (null = sem informação) e há quantos minutos foi atualizado. */
  status: [Situacao, number | null, number]
  movimentado: boolean
  /** Histórico simulado: máximo de sessões de carga por dia (interior e rodovia usam menos). */
  sessoesPorDia: number
}

const CONECTORES: Record<Perfil, [TipoConector, number, boolean][]> = {
  // Rodovia: rápido para todos os carros da lista (CCS2 e CHAdeMO) e AC de reserva.
  CORREDOR: [['CCS2', 150, true], ['CCS2', 60, true], ['CHADEMO', 50, true], ['TIPO2', 22, false]],
  HUB: [['CCS2', 150, true], ['CCS2', 150, true], ['CHADEMO', 50, true], ['TIPO2', 22, false]],
  RAPIDO: [['CCS2', 60, true], ['TIPO2', 22, false]],
  AC: [['TIPO2', 22, false], ['TIPO2', 22, false]],
}
const TEMPO_MEDIO: Record<Perfil, number> = { CORREDOR: 35, HUB: 25, RAPIDO: 30, AC: 50 }

// [chave, nome, endereço, lat, lng, perfil]
const LISTA: [string, string, string, number, number, Perfil][] = [
  // Ceará
  ['ce-fortaleza-meireles', 'Hub Beira-Mar Fortaleza', 'Av. da Abolição, 3000 · Meireles · Fortaleza-CE', -3.727, -38.499, 'HUB'],
  ['ce-fortaleza-aldeota', 'Eletroposto Aldeota', 'Av. Santos Dumont, 2500 · Aldeota · Fortaleza-CE', -3.7375, -38.5, 'RAPIDO'],
  ['ce-fortaleza-coco', 'Ponto Verde Cocó', 'Av. Washington Soares, 85 · Edson Queiroz · Fortaleza-CE', -3.77, -38.483, 'RAPIDO'],
  ['ce-fortaleza-parangaba', 'Recarga Parangaba', 'Av. João Pessoa, 6000 · Parangaba · Fortaleza-CE', -3.776, -38.562, 'AC'],
  ['ce-fortaleza-centro', 'Recarga Centro Fortaleza', 'Rua Senador Pompeu, 800 · Centro · Fortaleza-CE', -3.729, -38.529, 'AC'],
  ['ce-fortaleza-messejana', 'Estação Messejana', 'BR-116, km 10 · Messejana · Fortaleza-CE', -3.833, -38.493, 'CORREDOR'],
  ['ce-caucaia', 'Parada Elétrica BR-222 · Caucaia', 'BR-222, km 8 · Caucaia-CE', -3.736, -38.66, 'CORREDOR'],
  ['ce-sgamarante', 'Parada Elétrica BR-222 · São Gonçalo do Amarante', 'BR-222, km 50 · São Gonçalo do Amarante-CE', -3.61, -38.97, 'CORREDOR'],
  ['ce-itapaje', 'Parada Elétrica BR-222 · Itapajé', 'BR-222, km 120 · Itapajé-CE', -3.687, -39.585, 'CORREDOR'],
  ['ce-sobral', 'Hub Sobral', 'Av. John Sanford, 1000 · Sobral-CE', -3.688, -40.349, 'HUB'],
  ['ce-tiangua', 'Parada Elétrica BR-222 · Tianguá', 'BR-222, km 290 · Tianguá-CE', -3.732, -40.992, 'CORREDOR'],
  ['ce-itapipoca', 'Parada Elétrica CE-085 · Itapipoca', 'CE-085 · Itapipoca-CE', -3.494, -39.578, 'CORREDOR'],
  ['ce-amontada', 'Parada Elétrica CE-085 · Amontada', 'CE-085 · Amontada-CE', -3.36, -39.83, 'CORREDOR'],
  ['ce-jijoca', 'Eletroposto Jijoca', 'Centro · Jijoca de Jericoacoara-CE', -2.893, -40.515, 'RAPIDO'],
  ['ce-cascavel', 'Parada Elétrica CE-040 · Cascavel', 'CE-040 · Cascavel-CE', -4.133, -38.243, 'CORREDOR'],
  ['ce-aracati', 'Parada Elétrica BR-304 · Aracati', 'BR-304 · Aracati-CE', -4.562, -37.77, 'CORREDOR'],
  ['ce-pacajus', 'Parada Elétrica BR-116 · Pacajus', 'BR-116, km 50 · Pacajus-CE', -4.173, -38.461, 'CORREDOR'],
  ['ce-russas', 'Parada Elétrica BR-116 · Russas', 'BR-116 · Russas-CE', -4.94, -37.975, 'CORREDOR'],
  ['ce-tabuleiro', 'Parada Elétrica BR-116 · Tabuleiro do Norte', 'BR-116 · Tabuleiro do Norte-CE', -5.246, -38.128, 'CORREDOR'],
  ['ce-jaguaribe', 'Parada Elétrica BR-116 · Jaguaribe', 'BR-116 · Jaguaribe-CE', -5.892, -38.622, 'CORREDOR'],
  ['ce-ico', 'Parada Elétrica BR-116 · Icó', 'BR-116 · Icó-CE', -6.4, -38.861, 'CORREDOR'],
  ['ce-aurora', 'Parada Elétrica BR-116 · Aurora', 'BR-116 · Aurora-CE', -6.943, -38.968, 'CORREDOR'],
  ['ce-milagres', 'Parada Elétrica BR-116 · Milagres', 'BR-116 · Milagres-CE', -7.311, -38.946, 'CORREDOR'],
  ['ce-penaforte', 'Parada Elétrica BR-116 · Penaforte', 'BR-116 · Penaforte-CE', -7.832, -39.071, 'CORREDOR'],
  ['ce-juazeiro', 'Hub Juazeiro do Norte', 'Av. Padre Cícero, 2500 · Juazeiro do Norte-CE', -7.213, -39.315, 'HUB'],
  ['ce-crato', 'Recarga Crato', 'Centro · Crato-CE', -7.234, -39.41, 'RAPIDO'],
  ['ce-quixada', 'Recarga Quixadá', 'Centro · Quixadá-CE', -4.97, -39.015, 'RAPIDO'],
  ['ce-iguatu', 'Recarga Iguatu', 'Centro · Iguatu-CE', -6.36, -39.298, 'RAPIDO'],

  // Rio Grande do Norte
  ['rn-natal-pontanegra', 'Hub Ponta Negra', 'Av. Eng. Roberto Freire, 8000 · Ponta Negra · Natal-RN', -5.876, -35.181, 'HUB'],
  ['rn-natal-lagoanova', 'Eletroposto Lagoa Nova', 'Av. Senador Salgado Filho, 2200 · Lagoa Nova · Natal-RN', -5.813, -35.21, 'RAPIDO'],
  ['rn-natal-tirol', 'Recarga Tirol', 'Av. Hermes da Fonseca, 900 · Tirol · Natal-RN', -5.796, -35.205, 'AC'],
  ['rn-natal-zonanorte', 'Estação Zona Norte Natal', 'Av. Tomaz Landim · Igapó · Natal-RN', -5.765, -35.253, 'RAPIDO'],
  ['rn-parnamirim', 'Parada Elétrica BR-101 · Parnamirim', 'BR-101 · Parnamirim-RN', -5.915, -35.263, 'CORREDOR'],
  ['rn-goianinha', 'Parada Elétrica BR-101 · Goianinha', 'BR-101 · Goianinha-RN', -6.265, -35.21, 'CORREDOR'],
  ['rn-macaiba', 'Parada Elétrica BR-304 · Macaíba', 'BR-304 · Macaíba-RN', -5.858, -35.354, 'CORREDOR'],
  ['rn-lajes', 'Parada Elétrica BR-304 · Lajes', 'BR-304 · Lajes-RN', -5.7, -36.244, 'CORREDOR'],
  ['rn-angicos', 'Parada Elétrica BR-304 · Angicos', 'BR-304 · Angicos-RN', -5.666, -36.601, 'CORREDOR'],
  ['rn-assu', 'Parada Elétrica BR-304 · Assu', 'BR-304 · Assu-RN', -5.577, -36.909, 'CORREDOR'],
  ['rn-mossoro', 'Hub Mossoró', 'Av. Presidente Dutra · Mossoró-RN', -5.188, -37.344, 'HUB'],
  ['rn-caico', 'Recarga Caicó', 'Centro · Caicó-RN', -6.458, -37.097, 'RAPIDO'],

  // Paraíba
  ['pb-jp-manaira', 'Hub Manaíra', 'Av. Gov. Flávio Ribeiro Coutinho, 220 · Manaíra · João Pessoa-PB', -7.098, -34.842, 'HUB'],
  ['pb-jp-tambau', 'Ponto Verde Tambaú', 'Av. Nossa Senhora dos Navegantes · Tambaú · João Pessoa-PB', -7.117, -34.833, 'RAPIDO'],
  ['pb-jp-centro', 'Recarga Centro João Pessoa', 'Praça João Pessoa · Centro · João Pessoa-PB', -7.119, -34.88, 'AC'],
  ['pb-jp-bancarios', 'Estação Bancários', 'Rua Bancário Sérgio Guerra · Bancários · João Pessoa-PB', -7.153, -34.842, 'RAPIDO'],
  ['pb-mamanguape', 'Parada Elétrica BR-101 · Mamanguape', 'BR-101 · Mamanguape-PB', -6.839, -35.126, 'CORREDOR'],
  ['pb-gurinhem', 'Parada Elétrica BR-230 · Gurinhém', 'BR-230 · Gurinhém-PB', -7.124, -35.424, 'CORREDOR'],
  ['pb-campina', 'Hub Campina Grande', 'Av. Brasília · Campina Grande-PB', -7.23, -35.881, 'HUB'],
  ['pb-campina-catole', 'Recarga Catolé', 'Catolé · Campina Grande-PB', -7.24, -35.87, 'AC'],
  ['pb-soledade', 'Parada Elétrica BR-230 · Soledade', 'BR-230 · Soledade-PB', -7.058, -36.363, 'CORREDOR'],
  ['pb-santaluzia', 'Parada Elétrica BR-230 · Santa Luzia', 'BR-230 · Santa Luzia-PB', -6.872, -36.919, 'CORREDOR'],
  ['pb-patos', 'Hub Patos', 'BR-230 · Patos-PB', -7.024, -37.28, 'HUB'],
  ['pb-pombal', 'Parada Elétrica BR-230 · Pombal', 'BR-230 · Pombal-PB', -6.77, -37.802, 'CORREDOR'],
  ['pb-sousa', 'Recarga Sousa', 'Centro · Sousa-PB', -6.76, -38.23, 'RAPIDO'],
  ['pb-cajazeiras', 'Parada Elétrica BR-230 · Cajazeiras', 'BR-230 · Cajazeiras-PB', -6.89, -38.556, 'CORREDOR'],

  // Pernambuco (Recife e região metropolitana já têm os postos originais)
  ['pe-goiana', 'Parada Elétrica BR-101 · Goiana', 'BR-101 · Goiana-PE', -7.56, -35.002, 'CORREDOR'],
  ['pe-cabo', 'Parada Elétrica BR-101 · Cabo de Santo Agostinho', 'BR-101 · Cabo de Santo Agostinho-PE', -8.287, -35.035, 'CORREDOR'],
  ['pe-escada', 'Parada Elétrica BR-101 · Escada', 'BR-101 · Escada-PE', -8.359, -35.223, 'CORREDOR'],
  ['pe-palmares', 'Parada Elétrica BR-101 · Palmares', 'BR-101 · Palmares-PE', -8.683, -35.592, 'CORREDOR'],
  ['pe-portodegalinhas', 'Eletroposto Porto de Galinhas', 'PE-09 · Porto de Galinhas · Ipojuca-PE', -8.504, -35.006, 'RAPIDO'],
  ['pe-vitoria', 'Parada Elétrica BR-232 · Vitória de Santo Antão', 'BR-232 · Vitória de Santo Antão-PE', -8.118, -35.291, 'CORREDOR'],
  ['pe-gravata', 'Parada Elétrica BR-232 · Gravatá', 'BR-232 · Gravatá-PE', -8.201, -35.565, 'CORREDOR'],
  ['pe-caruaru', 'Hub Caruaru', 'BR-232 · Caruaru-PE', -8.284, -35.976, 'HUB'],
  ['pe-caruaru-nassau', 'Recarga Maurício de Nassau', 'Maurício de Nassau · Caruaru-PE', -8.268, -35.972, 'AC'],
  ['pe-saocaetano', 'Parada Elétrica BR-423 · São Caetano', 'BR-423 · São Caetano-PE', -8.326, -36.143, 'CORREDOR'],
  ['pe-garanhuns', 'Recarga Garanhuns', 'Centro · Garanhuns-PE', -8.89, -36.493, 'RAPIDO'],
  ['pe-belojardim', 'Parada Elétrica BR-232 · Belo Jardim', 'BR-232 · Belo Jardim-PE', -8.336, -36.424, 'CORREDOR'],
  ['pe-arcoverde', 'Parada Elétrica BR-232 · Arcoverde', 'BR-232 · Arcoverde-PE', -8.419, -37.054, 'CORREDOR'],
  ['pe-custodia', 'Parada Elétrica BR-232 · Custódia', 'BR-232 · Custódia-PE', -8.087, -37.643, 'CORREDOR'],
  ['pe-serratalhada', 'Hub Serra Talhada', 'BR-232 · Serra Talhada-PE', -7.986, -38.295, 'HUB'],
  ['pe-salgueiro', 'Hub Salgueiro', 'BR-116 · Salgueiro-PE', -8.074, -39.119, 'HUB'],
  ['pe-parnamirim', 'Parada Elétrica BR-232 · Parnamirim', 'BR-232 · Parnamirim-PE', -8.09, -39.578, 'CORREDOR'],
  ['pe-ouricuri', 'Parada Elétrica BR-316 · Ouricuri', 'BR-316 · Ouricuri-PE', -7.882, -40.082, 'CORREDOR'],
  ['pe-araripina', 'Parada Elétrica BR-316 · Araripina', 'BR-316 · Araripina-PE', -7.576, -40.498, 'CORREDOR'],
  ['pe-cabrobo', 'Parada Elétrica BR-428 · Cabrobó', 'BR-428 · Cabrobó-PE', -8.514, -39.31, 'CORREDOR'],
  ['pe-stamaria', 'Parada Elétrica BR-428 · Santa Maria da Boa Vista', 'BR-428 · Santa Maria da Boa Vista-PE', -8.808, -39.826, 'CORREDOR'],
  ['pe-lagoagrande', 'Parada Elétrica BR-428 · Lagoa Grande', 'BR-428 · Lagoa Grande-PE', -8.996, -40.272, 'CORREDOR'],
  ['pe-petrolina', 'Hub Petrolina', 'Av. Monsenhor Ângelo Sampaio · Petrolina-PE', -9.389, -40.503, 'HUB'],
  ['pe-petrolina-orla', 'Ponto Verde Orla Petrolina', 'Av. Cardoso de Sá · Centro · Petrolina-PE', -9.396, -40.51, 'RAPIDO'],

  // Alagoas
  ['al-novolino', 'Parada Elétrica BR-101 · Novo Lino', 'BR-101 · Novo Lino-AL', -8.94, -35.66, 'CORREDOR'],
  ['al-maragogi', 'Eletroposto Maragogi', 'AL-101 Norte · Maragogi-AL', -9.012, -35.223, 'RAPIDO'],
  ['al-messias', 'Parada Elétrica BR-101 · Messias', 'BR-101 · Messias-AL', -9.385, -35.84, 'CORREDOR'],
  ['al-maceio-pontaverde', 'Hub Ponta Verde', 'Av. Álvaro Otacílio · Ponta Verde · Maceió-AL', -9.663, -35.715, 'HUB'],
  ['al-maceio-jatiuca', 'Eletroposto Jatiúca', 'Av. Dr. Antônio Gouveia · Jatiúca · Maceió-AL', -9.648, -35.712, 'RAPIDO'],
  ['al-maceio-farol', 'Recarga Farol', 'Av. Fernandes Lima · Farol · Maceió-AL', -9.645, -35.735, 'AC'],
  ['al-maceio-tabuleiro', 'Estação Tabuleiro', 'BR-104 · Tabuleiro do Martins · Maceió-AL', -9.59, -35.75, 'RAPIDO'],
  ['al-saomiguel', 'Parada Elétrica BR-101 · São Miguel dos Campos', 'BR-101 · São Miguel dos Campos-AL', -9.781, -36.094, 'CORREDOR'],
  ['al-arapiraca', 'Hub Arapiraca', 'Centro · Arapiraca-AL', -9.752, -36.661, 'HUB'],
  ['al-teotonio', 'Parada Elétrica BR-101 · Teotônio Vilela', 'BR-101 · Teotônio Vilela-AL', -9.913, -36.352, 'CORREDOR'],
  ['al-portoreal', 'Parada Elétrica BR-101 · Porto Real do Colégio', 'BR-101 · Porto Real do Colégio-AL', -10.186, -36.84, 'CORREDOR'],
  ['al-penedo', 'Recarga Penedo', 'Centro Histórico · Penedo-AL', -10.29, -36.586, 'RAPIDO'],

  // Sergipe
  ['se-maruim', 'Parada Elétrica BR-101 · Maruim', 'BR-101 · Maruim-SE', -10.737, -37.082, 'CORREDOR'],
  ['se-socorro', 'Estação Nossa Senhora do Socorro', 'BR-101 · Nossa Senhora do Socorro-SE', -10.855, -37.126, 'RAPIDO'],
  ['se-aracaju-atalaia', 'Hub Atalaia', 'Av. Santos Dumont · Atalaia · Aracaju-SE', -10.98, -37.058, 'HUB'],
  ['se-aracaju-jardins', 'Eletroposto Jardins', 'Av. Ministro Geraldo Barreto Sobral · Jardins · Aracaju-SE', -10.944, -37.056, 'RAPIDO'],
  ['se-aracaju-centro', 'Recarga Centro Aracaju', 'Rua João Pessoa · Centro · Aracaju-SE', -10.911, -37.051, 'AC'],
  ['se-itabaiana', 'Recarga Itabaiana', 'Centro · Itabaiana-SE', -10.685, -37.425, 'RAPIDO'],
  ['se-lagarto', 'Recarga Lagarto', 'Centro · Lagarto-SE', -10.917, -37.65, 'AC'],
  ['se-estancia', 'Parada Elétrica BR-101 · Estância', 'BR-101 · Estância-SE', -11.268, -37.438, 'CORREDOR'],

  // Bahia
  ['ba-esplanada', 'Parada Elétrica BR-101 · Esplanada', 'BR-101 · Esplanada-BA', -11.796, -37.945, 'CORREDOR'],
  ['ba-alagoinhas', 'Parada Elétrica BR-101 · Alagoinhas', 'BR-101 · Alagoinhas-BA', -12.136, -38.419, 'CORREDOR'],
  ['ba-praiadoforte', 'Eletroposto Praia do Forte', 'BA-099 · Praia do Forte · Mata de São João-BA', -12.574, -38.003, 'RAPIDO'],
  ['ba-camacari', 'Parada Elétrica BA-093 · Camaçari', 'BA-093 · Camaçari-BA', -12.699, -38.324, 'CORREDOR'],
  ['ba-lauro', 'Estação Lauro de Freitas', 'Estrada do Coco · Lauro de Freitas-BA', -12.896, -38.327, 'RAPIDO'],
  ['ba-ssa-pituba', 'Hub Pituba', 'Av. Paulo VI · Pituba · Salvador-BA', -12.999, -38.458, 'HUB'],
  ['ba-ssa-iguatemi', 'Eletroposto Iguatemi Salvador', 'Av. Tancredo Neves · Caminho das Árvores · Salvador-BA', -12.979, -38.459, 'RAPIDO'],
  ['ba-ssa-graca', 'Recarga Graça', 'Rua da Graça · Graça · Salvador-BA', -13.0, -38.525, 'AC'],
  ['ba-ssa-paralela', 'Estação Paralela', 'Av. Luís Viana · Paralela · Salvador-BA', -12.937, -38.411, 'RAPIDO'],
  ['ba-ssa-itapua', 'Ponto Verde Itapuã', 'Rua da Música · Itapuã · Salvador-BA', -12.945, -38.364, 'AC'],
  ['ba-simoesfilho', 'Parada Elétrica BR-324 · Simões Filho', 'BR-324 · Simões Filho-BA', -12.784, -38.404, 'CORREDOR'],
  ['ba-ameliarodrigues', 'Parada Elétrica BR-324 · Amélia Rodrigues', 'BR-324 · Amélia Rodrigues-BA', -12.391, -38.756, 'CORREDOR'],
  ['ba-feira', 'Hub Feira de Santana', 'Av. Getúlio Vargas · Feira de Santana-BA', -12.266, -38.966, 'HUB'],
  ['ba-feira-centro', 'Recarga Feira Centro', 'Centro · Feira de Santana-BA', -12.255, -38.955, 'AC'],
  ['ba-serrinha', 'Parada Elétrica BR-116 · Serrinha', 'BR-116 · Serrinha-BA', -11.664, -39.007, 'CORREDOR'],
  ['ba-tucano', 'Parada Elétrica BR-116 · Tucano', 'BR-116 · Tucano-BA', -10.963, -38.789, 'CORREDOR'],
  ['ba-cruzdasalmas', 'Parada Elétrica BR-101 · Cruz das Almas', 'BR-101 · Cruz das Almas-BA', -12.67, -39.102, 'CORREDOR'],
  ['ba-santoantonio', 'Parada Elétrica BR-101 · Santo Antônio de Jesus', 'BR-101 · Santo Antônio de Jesus-BA', -12.969, -39.261, 'CORREDOR'],
  ['ba-gandu', 'Parada Elétrica BR-101 · Gandu', 'BR-101 · Gandu-BA', -13.744, -39.487, 'CORREDOR'],
  ['ba-ubaitaba', 'Parada Elétrica BR-101 · Ubaitaba', 'BR-101 · Ubaitaba-BA', -14.312, -39.323, 'CORREDOR'],
  ['ba-itabuna', 'Hub Itabuna', 'BR-101 · Itabuna-BA', -14.786, -39.28, 'HUB'],
  ['ba-ilheus', 'Eletroposto Ilhéus', 'Av. Soares Lopes · Centro · Ilhéus-BA', -14.789, -39.049, 'RAPIDO'],
  ['ba-camacan', 'Parada Elétrica BR-101 · Camacan', 'BR-101 · Camacan-BA', -15.418, -39.496, 'CORREDOR'],
  ['ba-itapebi', 'Parada Elétrica BR-101 · Itapebi', 'BR-101 · Itapebi-BA', -15.955, -39.532, 'CORREDOR'],
  ['ba-eunapolis', 'Parada Elétrica BR-101 · Eunápolis', 'BR-101 · Eunápolis-BA', -16.377, -39.58, 'CORREDOR'],
  ['ba-portoseguro', 'Eletroposto Porto Seguro', 'Av. 22 de Abril · Porto Seguro-BA', -16.444, -39.065, 'RAPIDO'],
  ['ba-itamaraju', 'Parada Elétrica BR-101 · Itamaraju', 'BR-101 · Itamaraju-BA', -17.04, -39.531, 'CORREDOR'],
  ['ba-teixeira', 'Hub Teixeira de Freitas', 'BR-101 · Teixeira de Freitas-BA', -17.535, -39.742, 'HUB'],
  ['ba-rafaeljambeiro', 'Parada Elétrica BR-116 · Rafael Jambeiro', 'BR-116 · Rafael Jambeiro-BA', -12.405, -39.501, 'CORREDOR'],
  ['ba-milagres', 'Parada Elétrica BR-116 · Milagres (BA)', 'BR-116 · Milagres-BA', -12.866, -39.858, 'CORREDOR'],
  ['ba-jaguaquara', 'Parada Elétrica BR-116 · Jaguaquara', 'BR-116 · Jaguaquara-BA', -13.53, -39.97, 'CORREDOR'],
  ['ba-jequie', 'Parada Elétrica BR-116 · Jequié', 'BR-116 · Jequié-BA', -13.858, -40.083, 'CORREDOR'],
  ['ba-pocoes', 'Parada Elétrica BR-116 · Poções', 'BR-116 · Poções-BA', -14.529, -40.365, 'CORREDOR'],
  ['ba-conquista', 'Hub Vitória da Conquista', 'BR-116 · Vitória da Conquista-BA', -14.862, -40.844, 'HUB'],
  ['ba-itaberaba', 'Parada Elétrica BR-242 · Itaberaba', 'BR-242 · Itaberaba-BA', -12.527, -40.307, 'CORREDOR'],
  ['ba-boavistatupim', 'Parada Elétrica BR-242 · Boa Vista do Tupim', 'BR-242 · Boa Vista do Tupim-BA', -12.656, -40.607, 'CORREDOR'],
  ['ba-lencois', 'Eletroposto Lençóis', 'BR-242 · Lençóis-BA', -12.563, -41.389, 'CORREDOR'],
  ['ba-seabra', 'Parada Elétrica BR-242 · Seabra', 'BR-242 · Seabra-BA', -12.418, -41.77, 'CORREDOR'],
  ['ba-ibitiara', 'Parada Elétrica BR-242 · Ibitiara', 'BR-242 · Ibitiara-BA', -12.651, -42.217, 'CORREDOR'],
  ['ba-ibotirama', 'Parada Elétrica BR-242 · Ibotirama', 'BR-242 · Ibotirama-BA', -12.185, -43.22, 'CORREDOR'],
  ['ba-cotegipe', 'Parada Elétrica BR-242 · Cotegipe', 'BR-242 · Cotegipe-BA', -12.025, -44.257, 'CORREDOR'],
  ['ba-barreiras', 'Hub Barreiras', 'BR-242 · Barreiras-BA', -12.145, -44.997, 'HUB'],
  ['ba-juazeiro', 'Recarga Juazeiro', 'Orla · Juazeiro-BA', -9.416, -40.503, 'RAPIDO'],

  // Piauí
  ['pi-teresina-joquei', 'Hub Jóquei', 'Av. Nossa Senhora de Fátima · Jóquei · Teresina-PI', -5.064, -42.782, 'HUB'],
  ['pi-teresina-centro', 'Recarga Centro Teresina', 'Av. Frei Serafim · Centro · Teresina-PI', -5.089, -42.804, 'AC'],
  ['pi-teresina-dirceu', 'Estação Dirceu', 'Av. Joaquim Nelson · Dirceu Arcoverde · Teresina-PI', -5.115, -42.748, 'RAPIDO'],
  ['pi-teresina-norte', 'Eletroposto Zona Norte Teresina', 'Av. Duque de Caxias · Teresina-PI', -5.03, -42.8, 'RAPIDO'],
  ['pi-campomaior', 'Parada Elétrica BR-343 · Campo Maior', 'BR-343 · Campo Maior-PI', -4.827, -42.168, 'CORREDOR'],
  ['pi-piripiri', 'Parada Elétrica BR-343 · Piripiri', 'BR-343 · Piripiri-PI', -4.273, -41.777, 'CORREDOR'],
  ['pi-piracuruca', 'Parada Elétrica BR-343 · Piracuruca', 'BR-343 · Piracuruca-PI', -3.929, -41.709, 'CORREDOR'],
  ['pi-buriti', 'Parada Elétrica BR-343 · Buriti dos Lopes', 'BR-343 · Buriti dos Lopes-PI', -3.175, -41.869, 'CORREDOR'],
  ['pi-parnaiba', 'Hub Parnaíba', 'Av. São Sebastião · Parnaíba-PI', -2.905, -41.776, 'HUB'],
  ['pi-aguabranca', 'Parada Elétrica BR-316 · Água Branca', 'BR-316 · Água Branca-PI', -5.893, -42.636, 'CORREDOR'],
  ['pi-valenca', 'Parada Elétrica BR-316 · Valença do Piauí', 'BR-316 · Valença do Piauí-PI', -6.407, -41.746, 'CORREDOR'],
  ['pi-picos', 'Hub Picos', 'BR-316 · Picos-PI', -7.077, -41.467, 'HUB'],
  ['pi-marcolandia', 'Parada Elétrica BR-316 · Marcolândia', 'BR-316 · Marcolândia-PI', -7.441, -40.66, 'CORREDOR'],
  ['pi-floriano', 'Recarga Floriano', 'Centro · Floriano-PI', -6.767, -43.022, 'RAPIDO'],
  ['pi-bomjesus', 'Recarga Bom Jesus', 'Centro · Bom Jesus-PI', -9.074, -44.358, 'AC'],

  // Maranhão
  ['ma-timon', 'Parada Elétrica BR-316 · Timon', 'BR-316 · Timon-MA', -5.094, -42.837, 'CORREDOR'],
  ['ma-caxias', 'Hub Caxias', 'BR-316 · Caxias-MA', -4.859, -43.356, 'HUB'],
  ['ma-codo', 'Parada Elétrica BR-316 · Codó', 'BR-316 · Codó-MA', -4.455, -43.885, 'CORREDOR'],
  ['ma-peritoro', 'Parada Elétrica BR-316 · Peritoró', 'BR-316 · Peritoró-MA', -4.374, -44.336, 'CORREDOR'],
  ['ma-miranda', 'Parada Elétrica BR-135 · Miranda do Norte', 'BR-135 · Miranda do Norte-MA', -3.565, -44.582, 'CORREDOR'],
  ['ma-bacabeira', 'Parada Elétrica BR-135 · Bacabeira', 'BR-135 · Bacabeira-MA', -2.966, -44.317, 'CORREDOR'],
  ['ma-saoluis-renascenca', 'Hub Renascença', 'Av. Colares Moreira · Renascença · São Luís-MA', -2.5, -44.29, 'HUB'],
  ['ma-saoluis-centro', 'Recarga Centro São Luís', 'Rua Grande · Centro · São Luís-MA', -2.53, -44.302, 'AC'],
  ['ma-saoluis-cohama', 'Eletroposto Cohama', 'Av. Daniel de La Touche · Cohama · São Luís-MA', -2.515, -44.248, 'RAPIDO'],
  ['ma-saoluis-calhau', 'Ponto Verde Calhau', 'Av. dos Holandeses · Calhau · São Luís-MA', -2.495, -44.255, 'RAPIDO'],
  ['ma-morros', 'Parada Elétrica BR-402 · Morros', 'BR-402 · Morros-MA', -2.864, -44.04, 'CORREDOR'],
  ['ma-humberto', 'Parada Elétrica BR-402 · Humberto de Campos', 'BR-402 · Humberto de Campos-MA', -2.598, -43.462, 'CORREDOR'],
  ['ma-barreirinhas', 'Eletroposto Barreirinhas', 'Centro · Barreirinhas-MA', -2.747, -42.827, 'RAPIDO'],
  ['ma-bacabal', 'Recarga Bacabal', 'Centro · Bacabal-MA', -4.225, -44.78, 'RAPIDO'],
  ['ma-dompedro', 'Parada Elétrica BR-135 · Dom Pedro', 'BR-135 · Dom Pedro-MA', -5.036, -44.441, 'CORREDOR'],
  ['ma-presidentedutra', 'Parada Elétrica BR-226 · Presidente Dutra', 'BR-226 · Presidente Dutra-MA', -5.29, -44.49, 'CORREDOR'],
  ['ma-barradocorda', 'Parada Elétrica BR-226 · Barra do Corda', 'BR-226 · Barra do Corda-MA', -5.505, -45.243, 'CORREDOR'],
  ['ma-grajau', 'Parada Elétrica BR-226 · Grajaú', 'BR-226 · Grajaú-MA', -5.819, -46.139, 'CORREDOR'],
  ['ma-amarante', 'Parada Elétrica BR-226 · Amarante do Maranhão', 'BR-226 · Amarante do Maranhão-MA', -5.569, -46.744, 'CORREDOR'],
  ['ma-imperatriz', 'Hub Imperatriz', 'BR-010 · Imperatriz-MA', -5.526, -47.478, 'HUB'],
  ['ma-balsas', 'Recarga Balsas', 'Centro · Balsas-MA', -7.532, -46.035, 'AC'],
]

const SITUACOES: Situacao[] = ['LIVRE', 'LIVRE', 'OCUPADO', 'EM_FILA', 'LIVRE', 'EM_FILA', 'OCUPADO']

/** Status inicial variado, mas sempre igual entre o banco e o servidor simulado. */
function statusInicial(i: number, perfil: Perfil): PostoRegional['status'] {
  // Alguns postos urbanos em manutenção; paradas de rodovia nunca (a viagem depende delas).
  if (perfil === 'AC' && i % 5 === 0) return ['MANUTENCAO', 0, 30 + i]
  const situacao = SITUACOES[i % SITUACOES.length]
  const fila = situacao === 'EM_FILA' ? 1 + (i % 3) : 0
  // A cada 11, um dado desatualizado (mais de 30 min), para o selo e o painel do Operador.
  const haMin = i % 11 === 0 ? 45 + (i % 5) * 20 : 2 + ((i * 7) % 24)
  return [situacao, fila, haMin]
}

export const POSTOS_NORDESTE: PostoRegional[] = LISTA.map(([chave, nome, endereco, lat, lng, perfil], i) => ({
  chave,
  nome,
  endereco,
  lat,
  lng,
  tempoMedio: TEMPO_MEDIO[perfil],
  conectores: CONECTORES[perfil],
  status: statusInicial(i, perfil),
  movimentado: perfil === 'HUB',
  sessoesPorDia: perfil === 'HUB' ? 6 : 3,
}))

// [id, nome, endereço, lat, lng, apelidos]: destinos para a busca e para a voz ("me leva para Salvador").
export const LUGARES_NORDESTE: [string, string, string, number, number, string?][] = [
  ['d-fortaleza', 'Fortaleza', 'Praça do Ferreira · Centro · Fortaleza-CE', -3.727, -38.527, 'ceara'],
  ['d-beira-mar-fortaleza', 'Beira-Mar de Fortaleza', 'Av. Beira-Mar · Meireles · Fortaleza-CE', -3.725, -38.495, 'fortaleza praia'],
  ['d-jericoacoara', 'Jericoacoara', 'Jijoca de Jericoacoara-CE', -2.796, -40.512, 'jeri praia'],
  ['d-juazeiro-norte', 'Juazeiro do Norte', 'Juazeiro do Norte-CE', -7.213, -39.315, 'padre cicero cariri'],
  ['d-sobral', 'Sobral', 'Sobral-CE', -3.688, -40.349],
  ['d-natal', 'Natal', 'Ponta Negra · Natal-RN', -5.876, -35.178, 'rio grande do norte morro do careca ponta negra'],
  ['d-mossoro', 'Mossoró', 'Mossoró-RN', -5.188, -37.344],
  ['d-joao-pessoa', 'João Pessoa', 'Tambaú · João Pessoa-PB', -7.117, -34.83, 'paraiba tambau'],
  ['d-campina-grande', 'Campina Grande', 'Parque do Povo · Campina Grande-PB', -7.224, -35.882, 'sao joao'],
  ['d-caruaru', 'Caruaru', 'Pátio de Eventos · Caruaru-PE', -8.283, -35.97],
  ['d-garanhuns', 'Garanhuns', 'Garanhuns-PE', -8.89, -36.493],
  ['d-petrolina', 'Petrolina', 'Orla · Petrolina-PE', -9.396, -40.511],
  ['d-porto-galinhas', 'Porto de Galinhas', 'Ipojuca-PE', -8.504, -35.006, 'praia ipojuca'],
  ['d-maceio', 'Maceió', 'Pajuçara · Maceió-AL', -9.667, -35.72, 'alagoas pajucara'],
  ['d-maragogi', 'Maragogi', 'Maragogi-AL', -9.012, -35.223, 'praia'],
  ['d-aracaju', 'Aracaju', 'Orla de Atalaia · Aracaju-SE', -10.985, -37.055, 'sergipe atalaia'],
  ['d-salvador', 'Salvador', 'Pelourinho · Salvador-BA', -12.973, -38.508, 'bahia pelourinho centro historico'],
  ['d-farol-barra', 'Farol da Barra', 'Barra · Salvador-BA', -13.009, -38.531, 'barra salvador'],
  ['d-feira-santana', 'Feira de Santana', 'Feira de Santana-BA', -12.266, -38.966],
  ['d-praia-forte', 'Praia do Forte', 'Mata de São João-BA', -12.574, -38.003],
  ['d-porto-seguro', 'Porto Seguro', 'Porto Seguro-BA', -16.444, -39.065],
  ['d-ilheus', 'Ilhéus', 'Ilhéus-BA', -14.789, -39.049],
  ['d-vitoria-conquista', 'Vitória da Conquista', 'Vitória da Conquista-BA', -14.862, -40.844, 'conquista'],
  ['d-lencois', 'Lençóis', 'Chapada Diamantina · Lençóis-BA', -12.563, -41.389, 'chapada diamantina'],
  ['d-teresina', 'Teresina', 'Centro · Teresina-PI', -5.089, -42.804, 'piaui'],
  ['d-parnaiba', 'Parnaíba', 'Delta do Parnaíba · Parnaíba-PI', -2.905, -41.776, 'delta'],
  ['d-sao-luis', 'São Luís', 'Centro Histórico · São Luís-MA', -2.53, -44.302, 'maranhao'],
  ['d-barreirinhas', 'Barreirinhas', 'Lençóis Maranhenses · Barreirinhas-MA', -2.747, -42.827, 'lencois maranhenses'],
  ['d-imperatriz', 'Imperatriz', 'Imperatriz-MA', -5.526, -47.478],
]
