/* Subconjunto do pacote oficial agora-token (ISC, AgoraIO) com os construtores
   AccessToken2 usados pelo Walk n' Talk. Vendorizado para o servidor rodar sem npm. */
module.exports = {
  RtcTokenBuilder: require('./src/RtcTokenBuilder2').RtcTokenBuilder,
  RtcRole: require('./src/RtcTokenBuilder2').Role,
  ConvoAITokenBuilder: require('./src/ConvoAITokenBuilder').ConvoAITokenBuilder
};
