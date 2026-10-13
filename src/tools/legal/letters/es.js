/** Plantillas de cartas en español; estructura descrita en en.js. */
export default {
  common: {
    placeDate: '{place}, {date}',
    subject: 'Asunto:',
    greeting: 'Estimados señores:',
    closing: 'Atentamente,',
    signature: 'Firma',
    email: 'Correo electrónico: {value}',
    phone: 'Teléfono: {value}',
    id: 'Documento de identidad: {value}',
  },
  docs: {
    gdprAccess: {
      title: 'Solicitud de acceso a datos personales',
      subject: 'Solicitud de acceso a datos personales (artículo 15 del RGPD)',
      body: [
        'Por medio de la presente, ejerzo mi derecho de acceso conforme al artículo 15 del Reglamento (UE) 2016/679 (Reglamento General de Protección de Datos, RGPD).',
        { if: 'reference', text: 'Para facilitar mi identificación, les indico que mi número de cliente o de cuenta con ustedes es {reference}.' },
        'Les ruego que me confirmen si están tratando datos personales que me conciernen y, en tal caso, que me faciliten:',
        {
          list: [
            { if: 'copy', text: 'una copia de todos los datos personales que conservan sobre mí (artículo 15, apartado 3, del RGPD);' },
            'los fines del tratamiento y las categorías de datos personales de que se trate;',
            'los destinatarios o las categorías de destinatarios a los que se han comunicado o se comunicarán los datos, en particular los destinatarios en terceros países;',
            'el plazo previsto de conservación de los datos o, de no ser posible, los criterios utilizados para determinarlo;',
            'el origen de los datos, cuando no se hayan obtenido de mí;',
            'la existencia de decisiones automatizadas, incluida la elaboración de perfiles, e información significativa sobre la lógica aplicada.',
          ],
        },
        { if: 'details', text: '{details}' },
        'Conforme al artículo 12, apartado 3, del RGPD, les ruego que respondan sin dilación indebida y, en cualquier caso, en el plazo de un mes a partir de la recepción de esta solicitud. Conforme al artículo 12, apartado 5, la información debe facilitarse a título gratuito.',
        'Si no recibo una respuesta completa en dicho plazo, me reservo el derecho a presentar una reclamación ante la Agencia Española de Protección de Datos (AEPD) u otra autoridad de control competente.',
      ],
    },
    gdprRectification: {
      title: 'Solicitud de rectificación de datos personales',
      subject: 'Solicitud de rectificación de datos personales (artículo 16 del RGPD)',
      body: [
        'Por medio de la presente, ejerzo mi derecho de rectificación conforme al artículo 16 del Reglamento (UE) 2016/679 (RGPD).',
        { if: 'reference', text: 'Mi número de cliente o de cuenta con ustedes es {reference}.' },
        'Los siguientes datos personales que conservan sobre mí son inexactos o incompletos:',
        '{incorrect}',
        'Les ruego que los rectifiquen de la siguiente manera:',
        '{correct}',
        'Conforme al artículo 19 del RGPD, les ruego asimismo que comuniquen la rectificación a cada uno de los destinatarios a los que se hayan comunicado estos datos.',
        'Les ruego que me confirmen la rectificación sin dilación indebida y, en cualquier caso, en el plazo de un mes a partir de la recepción de esta solicitud (artículo 12, apartado 3, del RGPD).',
      ],
    },
    gdprErasure: {
      title: 'Solicitud de supresión de datos personales',
      subject: 'Solicitud de supresión de datos personales (artículo 17 del RGPD)',
      body: [
        'Por medio de la presente, ejerzo mi derecho de supresión («derecho al olvido») conforme al artículo 17 del Reglamento (UE) 2016/679 (RGPD).',
        { if: 'reference', text: 'Mi número de cliente o de cuenta con ustedes es {reference}.' },
        'Les ruego que supriman sin dilación indebida todos los datos personales que me conciernen, por los siguientes motivos:',
        {
          list: [
            { if: 'groundNotNeeded', text: 'los datos ya no son necesarios en relación con los fines para los que fueron recogidos (artículo 17, apartado 1, letra a), del RGPD);' },
            { if: 'groundConsent', text: 'retiro el consentimiento en que se basa el tratamiento, y este no se basa en otro fundamento jurídico (artículo 17, apartado 1, letra b), del RGPD);' },
            { if: 'groundObjection', text: 'me opongo al tratamiento y no prevalecen otros motivos legítimos para él, o los datos se tratan con fines de mercadotecnia directa (artículo 17, apartado 1, letra c), del RGPD);' },
            { if: 'groundUnlawful', text: 'los datos han sido tratados ilícitamente (artículo 17, apartado 1, letra d), del RGPD).' },
          ],
        },
        { if: 'details', text: '{details}' },
        'Si han hecho públicos estos datos o los han comunicado a terceros, les ruego que adopten medidas razonables para informarles de esta solicitud (artículos 17, apartado 2, y 19 del RGPD).',
        'Les ruego que me confirmen la supresión sin dilación indebida y, en cualquier caso, en el plazo de un mes a partir de la recepción de esta solicitud (artículo 12, apartado 3, del RGPD). Si consideran que es aplicable alguna excepción, les ruego que la indiquen junto con sus motivos.',
      ],
    },
    gdprObjection: {
      title: 'Oposición al tratamiento de datos personales',
      subject: 'Oposición al tratamiento de datos personales (artículo 21 del RGPD)',
      body: [
        'Por medio de la presente, y conforme al artículo 21 del Reglamento (UE) 2016/679 (RGPD), me opongo al tratamiento de mis datos personales.',
        { if: 'reference', text: 'Mi número de cliente o de cuenta con ustedes es {reference}.' },
        { if: 'marketing', text: 'Me opongo a todo tratamiento de mis datos personales con fines de mercadotecnia directa, incluida la elaboración de perfiles relacionada con ella. Conforme al artículo 21, apartado 3, del RGPD, deben dejar de tratar mis datos para dichos fines.' },
        { if: 'reasons', text: 'Me opongo al tratamiento basado en el interés legítimo o en el cumplimiento de una misión realizada en interés público, por los siguientes motivos relacionados con mi situación particular: {reasons}' },
        'Les ruego que cesen en el tratamiento y me lo confirmen sin dilación indebida y, en cualquier caso, en el plazo de un mes a partir de la recepción de esta solicitud (artículo 12, apartado 3, del RGPD).',
      ],
    },
    gdprPortability: {
      title: 'Solicitud de portabilidad de los datos',
      subject: 'Solicitud de portabilidad de los datos (artículo 20 del RGPD)',
      body: [
        'Por medio de la presente, ejerzo mi derecho a la portabilidad de los datos conforme al artículo 20 del Reglamento (UE) 2016/679 (RGPD).',
        { if: 'reference', text: 'Mi número de cliente o de cuenta con ustedes es {reference}.' },
        'Les ruego que me faciliten los datos personales que me conciernen y que yo les he facilitado, en un formato estructurado, de uso común y de lectura mecánica (por ejemplo, CSV, JSON o XML).',
        { if: 'newController', text: 'Cuando sea técnicamente posible, les ruego que transmitan estos datos directamente a {newController} (artículo 20, apartado 2, del RGPD).' },
        'Les ruego que lo hagan a título gratuito, sin dilación indebida y, en cualquier caso, en el plazo de un mes a partir de la recepción de esta solicitud (artículo 12, apartado 3, del RGPD).',
      ],
    },
    gdprConsent: {
      title: 'Retirada del consentimiento',
      subject: 'Retirada del consentimiento para el tratamiento de datos personales (artículo 7, apartado 3, del RGPD)',
      body: [
        'Conforme al artículo 7, apartado 3, del Reglamento (UE) 2016/679 (RGPD), retiro, con efecto inmediato, mi consentimiento para el tratamiento de mis datos personales con la siguiente finalidad: {processing}.',
        { if: 'reference', text: 'Mi número de cliente o de cuenta con ustedes es {reference}.' },
        'Les ruego que cesen en este tratamiento y, salvo que exista otro fundamento jurídico, supriman los datos afectados (artículo 17, apartado 1, letra b), del RGPD).',
        'Les ruego que me confirmen las medidas adoptadas en el plazo de un mes a partir de la recepción de esta carta (artículo 12, apartado 3, del RGPD).',
      ],
    },
    formalNotice: {
      title: 'Requerimiento de pago',
      subject: 'Requerimiento de pago de {amount}',
      body: [
        'En virtud de {basis}, adeuda usted a {senderName} la cantidad de {amount}, vencida el {dueDate} y pendiente de pago a fecha de hoy.',
        'Por medio de la presente, {senderName} le requiere formalmente para que abone dicha cantidad en el plazo de {payDays} días desde la recepción de esta carta.',
        { if: 'iban', text: 'El pago puede realizarse mediante transferencia bancaria a la cuenta {iban}, cuyo titular es {senderName}.' },
        { if: 'interest', text: 'Los intereses de demora previstos en el contrato o en la ley siguen devengándose hasta el pago íntegro de la deuda.' },
        'Si la cantidad no se abona en dicho plazo, {senderName} ejercitará las acciones judiciales oportunas para su reclamación, sin más aviso, y solicitará al tribunal que le condene al pago de las costas.',
        'Si ya ha efectuado el pago, no tenga en cuenta esta carta y remita, por favor, el justificante de pago.',
      ],
    },
    powerOfAttorney: {
      title: 'Autorización',
      body: [
        'Yo, {senderName}, con domicilio en {senderAddress}{senderIdText}, por medio del presente documento autorizo a',
        '{agentName}{agentAddressText}{agentIdText},',
        'para que actúe en mi nombre y representación en los siguientes asuntos:',
        '{powers}',
        'A tal efecto, la persona autorizada podrá firmar, presentar y recibir cuantos documentos sean necesarios y efectuar cuantas declaraciones se requieran, ante cualquier autoridad o persona.',
        { if: 'validUntil', text: 'La presente autorización es válida hasta el {validUntil}, salvo revocación anterior.' },
        { unless: 'validUntil', text: 'La presente autorización es válida hasta su revocación por escrito.' },
      ],
    },
  },
  parts: {
    senderIdText: ', con documento de identidad {value}',
    agentAddressText: ', con domicilio en {value}',
    agentIdText: ', con documento de identidad {value}',
  },
};
