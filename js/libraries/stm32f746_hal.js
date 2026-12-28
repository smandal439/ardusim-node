/**
 * STM32F746NGH6 Register-Level & CubeHAL Plugin for ArduSim
 *
 * Provides authentic STM32F746 register definitions, C-to-JS transpilation,
 * and peripheral runtime simulation:
 *   - GPIO (GPIOA..GPIOK: MODER, OTYPER, OSPEEDR, PUPDR, IDR, ODR, BSRR, AFRL, AFRH)
 *   - EXTI & NVIC (External Interrupts on GPIO_MODE_IT_*, HAL_GPIO_EXTI_Callback, EXTI*_IRQHandler)
 *   - RCC & SysTick (AHB1/APB1/APB2 clock enables, HAL_GetTick, HAL_Delay)
 *   - USART1..6 & UART4..5 (Register TX/RX + F7 ISR/RDR/TDR, HAL_UART_Init/Transmit/Receive/_IT, printf)
 *   - ADC1..3 (12/10/8/6-bit, HAL_ADC_Init/ConfigChannel/Start/PollForConversion/GetValue/Stop, internal temp/VREFINT)
 *   - DAC1..2 (12-bit PA4/A1 & PA5/A2, HAL_DAC_*, register DHR12R1/2 + DSO waveform history)
 *   - TIM1..14 (Hardware timer interrupts, HAL_TIM_Base_*, HAL_TIM_PWM_*, dynamic CNT, D3..D6/D9..D12 PWM)
 *   - I2C1..3 (HAL_I2C_Init, Master_Transmit/Receive, Mem_Read/Write + Register SR1/SR2/DR + canvas I2C sensor bus)
 *   - SPI1..4 (HAL_SPI_Init/Transmit/Receive/TransmitReceive + Register SR/DR bit-banged MOSI/MISO/SCK)
 *   - RTC (HAL_RTC_Init/SetTime/GetTime/SetDate/GetDate + RTC->TR/DR advancing with simTime)
 *   - RNG (HAL_RNG_Init/GenerateRandomNumber + RNG->SR/DR)
 *   - IWDG (HAL_IWDG_Init/Refresh + watchdog timeout reset)
 *   - CRC (HAL_CRC_Init/Calculate/Accumulate IEEE 802.3 CRC-32)
 *   - Ethernet MAC/DMA & LAN8742A PHY + Touchscreen FT5336 (BSP_TS) + User Button B1 (BSP_PB) + MicroSD FatFs
 *   - Live Register Viewer snapshot via self._stm32_getRegisters()
 */
window.ArduinoLibs = window.ArduinoLibs || {};
window.ArduinoLibs['STM32F746'] = {
  classes: [],
  includes: [],
  priority: 2,

  constants: {
    // HAL Status & Common Macros
    HAL_OK: 0,
    HAL_ERROR: 1,
    HAL_BUSY: 2,
    HAL_TIMEOUT: 3,
    HAL_MAX_DELAY: 0xFFFFFFFF,
    ENABLE: 1,
    DISABLE: 0,
    SET: 1,
    RESET: 0,

    // GPIO Port Bases
    GPIOA_BASE: 0x40020000,
    GPIOB_BASE: 0x40020400,
    GPIOC_BASE: 0x40020800,
    GPIOD_BASE: 0x40020C00,
    GPIOE_BASE: 0x40021000,
    GPIOF_BASE: 0x40021400,
    GPIOG_BASE: 0x40021800,
    GPIOH_BASE: 0x40021C00,
    GPIOI_BASE: 0x40022000,
    GPIOJ_BASE: 0x40022400,
    GPIOK_BASE: 0x40022800,

    GPIO_MODER:   0x00,
    GPIO_OTYPER:  0x04,
    GPIO_OSPEEDR: 0x08,
    GPIO_PUPDR:   0x0C,
    GPIO_IDR:     0x10,
    GPIO_ODR:     0x14,
    GPIO_BSRR:    0x18,
    GPIO_LCKR:    0x1C,
    GPIO_AFRL:    0x20,
    GPIO_AFRH:    0x24,

    GPIOA_MODER:   0x40020000, GPIOA_OTYPER:  0x40020004, GPIOA_OSPEEDR: 0x40020008,
    GPIOA_PUPDR:   0x4002000C, GPIOA_IDR:     0x40020010, GPIOA_ODR:     0x40020014, GPIOA_BSRR: 0x40020018,
    GPIOB_MODER:   0x40020400, GPIOB_OTYPER:  0x40020404, GPIOB_OSPEEDR: 0x40020408,
    GPIOB_PUPDR:   0x4002040C, GPIOB_IDR:     0x40020410, GPIOB_ODR:     0x40020414, GPIOB_BSRR: 0x40020418,
    GPIOC_MODER:   0x40020800, GPIOC_OTYPER:  0x40020804, GPIOC_OSPEEDR: 0x40020808,
    GPIOC_PUPDR:   0x4002080C, GPIOC_IDR:     0x40020810, GPIOC_ODR:     0x40020814, GPIOC_BSRR: 0x40020818,
    GPIOD_MODER:   0x40020C00, GPIOD_OTYPER:  0x40020C04, GPIOD_OSPEEDR: 0x40020C08,
    GPIOD_PUPDR:   0x40020C0C, GPIOD_IDR:     0x40020C10, GPIOD_ODR:     0x40020C14, GPIOD_BSRR: 0x40020C18,
    GPIOE_MODER:   0x40021000, GPIOE_OTYPER:  0x40021004, GPIOE_OSPEEDR: 0x40021008,
    GPIOE_PUPDR:   0x4002100C, GPIOE_IDR:     0x40021010, GPIOE_ODR:     0x40021014, GPIOE_BSRR: 0x40021018,
    GPIOF_MODER:   0x40021400, GPIOF_OTYPER:  0x40021404, GPIOF_OSPEEDR: 0x40021408,
    GPIOF_PUPDR:   0x4002140C, GPIOF_IDR:     0x40021410, GPIOF_ODR:     0x40021414, GPIOF_BSRR: 0x40021418,
    GPIOG_MODER:   0x40021800, GPIOG_OTYPER:  0x40021804, GPIOG_OSPEEDR: 0x40021808,
    GPIOG_PUPDR:   0x4002180C, GPIOG_IDR:     0x40021810, GPIOG_ODR:     0x40021814, GPIOG_BSRR: 0x40021818,
    GPIOH_MODER:   0x40021C00, GPIOH_OTYPER:  0x40021C04, GPIOH_OSPEEDR: 0x40021C08,
    GPIOH_PUPDR:   0x40021C0C, GPIOH_IDR:     0x40021C10, GPIOH_ODR:     0x40021C14, GPIOH_BSRR: 0x40021C18,
    GPIOI_MODER:   0x40022000, GPIOI_OTYPER:  0x40022004, GPIOI_OSPEEDR: 0x40022008,
    GPIOI_PUPDR:   0x4002200C, GPIOI_IDR:     0x40022010, GPIOI_ODR:     0x40022014, GPIOI_BSRR: 0x40022018,
    GPIOJ_MODER:   0x40022400, GPIOJ_OTYPER:  0x40022404, GPIOJ_OSPEEDR: 0x40022408,
    GPIOJ_PUPDR:   0x4002240C, GPIOJ_IDR:     0x40022410, GPIOJ_ODR:     0x40022414, GPIOJ_BSRR: 0x40022418,
    GPIOK_MODER:   0x40022800, GPIOK_OTYPER:  0x40022804, GPIOK_OSPEEDR: 0x40022808,
    GPIOK_PUPDR:   0x4002280C, GPIOK_IDR:     0x40022810, GPIOK_ODR:     0x40022814, GPIOK_BSRR: 0x40022818,

    RCC_BASE:     0x40023800,
    GPIOA: 0x40020000, GPIOB: 0x40020400, GPIOC: 0x40020800,
    GPIOD: 0x40020C00, GPIOE: 0x40021000, GPIOF: 0x40021400,
    GPIOG: 0x40021800, GPIOH: 0x40021C00, GPIOI: 0x40022000,
    GPIOJ: 0x40022400, GPIOK: 0x40022800,

    RCC_CR:         0x40023800,
    RCC_PLLCFGR:    0x40023804,
    RCC_CFGR:       0x40023808,
    RCC_CIR:        0x4002380C,
    RCC_AHB1RSTR:   0x40023810,
    RCC_AHB2RSTR:   0x40023814,
    RCC_AHB3RSTR:   0x40023818,
    RCC_APB1RSTR:   0x40023820,
    RCC_APB2RSTR:   0x40023824,
    RCC_AHB1ENR:    0x40023830,
    RCC_AHB2ENR:    0x40023834,
    RCC_AHB3ENR:    0x40023838,
    RCC_APB1ENR:    0x40023840,
    RCC_APB2ENR:    0x40023844,
    RCC_AHB1LPENR:  0x40023850,
    RCC_APB1LPENR:  0x40023858,
    RCC_APB2LPENR:  0x4002385C,
    RCC_BDCR:       0x40023870,
    RCC_CSR:        0x40023874,
    RCC_SSCGR:      0x40023880,
    RCC_PLLI2SCFGR: 0x40023884,

    // EXTI & SYSCFG & NVIC
    EXTI_BASE:   0x40013C00,
    SYSCFG_BASE: 0x40013800,
    EXTI0_IRQn: 6,
    EXTI1_IRQn: 7,
    EXTI2_IRQn: 8,
    EXTI3_IRQn: 9,
    EXTI4_IRQn: 10,
    EXTI9_5_IRQn: 23,
    TIM2_IRQn: 28,
    TIM3_IRQn: 29,
    TIM4_IRQn: 30,
    I2C1_EV_IRQn: 31,
    SPI1_IRQn: 35,
    USART1_IRQn: 37,
    USART2_IRQn: 38,
    USART3_IRQn: 39,
    EXTI15_10_IRQn: 40,
    TIM5_IRQn: 50,
    USART6_IRQn: 71,

    // USART / UART
    USART1_BASE:  0x40011000,
    USART2_BASE:  0x40004400,
    USART3_BASE:  0x40004800,
    UART4_BASE:   0x40004C00,
    UART5_BASE:   0x40005000,
    USART6_BASE:  0x40011400,

    USART1: 'USART1',
    USART2: 'USART2',
    USART3: 'USART3',
    UART4:  'UART4',
    UART5:  'UART5',
    USART6: 'USART6',

    USART_SR:   0x00,
    USART_DR:   0x04,
    USART_BRR:  0x08,
    USART_CR1:  0x0C,
    USART_CR2:  0x10,
    USART_CR3:  0x14,
    USART_ISR:  0x1C,
    USART_RDR:  0x24,
    USART_TDR:  0x28,

    USART1_SR:  0x40011000, USART1_DR:  0x40011004, USART1_BRR: 0x40011008, USART1_CR1: 0x4001100C,
    USART2_SR:  0x40004400, USART2_DR:  0x40004404, USART2_BRR: 0x40004408, USART2_CR1: 0x4000440C,
    USART3_SR:  0x40004800, USART3_DR:  0x40004804, USART3_BRR: 0x40004808, USART3_CR1: 0x4000480C,
    UART4_SR:   0x40004C00, UART4_DR:   0x40004C04, UART4_BRR:  0x40004C08, UART4_CR1:  0x40004C0C,
    UART5_SR:   0x40005000, UART5_DR:   0x40005004, UART5_BRR:  0x40005008, UART5_CR1:  0x4000500C,
    USART6_SR:  0x40011400, USART6_DR:  0x40011404, USART6_BRR: 0x40011408, USART6_CR1: 0x4001140C,

    UART_WORDLENGTH_8B: 0x0000,
    UART_WORDLENGTH_9B: 0x1000,
    UART_STOPBITS_1:    0x0000,
    UART_STOPBITS_2:    0x2000,
    UART_PARITY_NONE:   0x0000,
    UART_PARITY_EVEN:   0x0400,
    UART_PARITY_ODD:    0x0600,
    UART_MODE_RX:       0x0004,
    UART_MODE_TX:       0x0008,
    UART_MODE_TX_RX:    0x000C,
    UART_HWCONTROL_NONE: 0x0000,

    // ADC
    ADC1_BASE:   0x40012000,
    ADC2_BASE:   0x40012400,
    ADC3_BASE:   0x40012800,
    ADC1: 'ADC1',
    ADC2: 'ADC2',
    ADC3: 'ADC3',
    ADC_SR:      0x00,
    ADC_CR1:     0x04,
    ADC_CR2:     0x08,
    ADC_SMPR1:   0x0C,
    ADC_SMPR2:   0x10,
    ADC_JOFR1:   0x14,
    ADC_JOFR2:   0x18,
    ADC_JOFR3:   0x1C,
    ADC_JOFR4:   0x20,
    ADC_HTR:     0x24,
    ADC_LTR:     0x28,
    ADC_SQR1:    0x2C,
    ADC_SQR2:    0x30,
    ADC_SQR3:    0x34,
    ADC_JSQR:    0x38,
    ADC_JDR1:    0x3C,
    ADC_JDR2:    0x40,
    ADC_JDR3:    0x44,
    ADC_JDR4:    0x48,
    ADC_DR:      0x4C,
    ADC_CCR:     0x40012300,

    ADC_CHANNEL_0: 0, ADC_CHANNEL_1: 1, ADC_CHANNEL_2: 2, ADC_CHANNEL_3: 3,
    ADC_CHANNEL_4: 4, ADC_CHANNEL_5: 5, ADC_CHANNEL_6: 6, ADC_CHANNEL_7: 7,
    ADC_CHANNEL_8: 8, ADC_CHANNEL_9: 9, ADC_CHANNEL_10: 10, ADC_CHANNEL_11: 11,
    ADC_CHANNEL_12: 12, ADC_CHANNEL_13: 13, ADC_CHANNEL_14: 14, ADC_CHANNEL_15: 15,
    ADC_CHANNEL_VREFINT: 17,
    ADC_CHANNEL_TEMPSENSOR: 18,
    ADC_SAMPLETIME_3CYCLES: 0,
    ADC_SAMPLETIME_15CYCLES: 1,
    ADC_SAMPLETIME_28CYCLES: 2,
    ADC_SAMPLETIME_56CYCLES: 3,
    ADC_SAMPLETIME_84CYCLES: 4,
    ADC_SAMPLETIME_112CYCLES: 5,
    ADC_SAMPLETIME_144CYCLES: 6,
    ADC_SAMPLETIME_480CYCLES: 7,
    ADC_RESOLUTION_12B: 12,
    ADC_RESOLUTION_10B: 10,
    ADC_RESOLUTION_8B:  8,
    ADC_RESOLUTION_6B:  6,
    ADC_CLOCK_SYNC_PCLK_DIV2: 0,
    ADC_CLOCK_SYNC_PCLK_DIV4: 1,
    ADC_CLOCK_SYNC_PCLK_DIV6: 2,
    ADC_CLOCK_SYNC_PCLK_DIV8: 3,
    ADC_SOFTWARE_START: 1,

    // DAC
    DAC_BASE: 0x40007400,
    DAC: 'DAC',
    DAC1: 'DAC',
    DAC_CHANNEL_1: 0,
    DAC_CHANNEL_2: 16,
    DAC_ALIGN_12B_R: 0,
    DAC_ALIGN_12B_L: 4,
    DAC_ALIGN_8B_R:  8,
    DAC_TRIGGER_NONE: 0,
    DAC_TRIGGER_SOFTWARE: 0x3C,

    // Timers
    TIM1_BASE:   0x40010000,
    TIM2_BASE:   0x40000000,
    TIM3_BASE:   0x40000400,
    TIM4_BASE:   0x40000800,
    TIM5_BASE:   0x40000C00,
    TIM6_BASE:   0x40001000,
    TIM7_BASE:   0x40001400,
    TIM8_BASE:   0x40010400,
    TIM9_BASE:   0x40014000,
    TIM10_BASE:  0x40014400,
    TIM11_BASE:  0x40014800,
    TIM12_BASE:  0x40001800,
    TIM13_BASE:  0x40001C00,
    TIM14_BASE:  0x40002000,

    TIM_CR1:   0x00,
    TIM_CR2:   0x04,
    TIM_SMCR:  0x08,
    TIM_DIER:  0x0C,
    TIM_SR:    0x10,
    TIM_EGR:   0x14,
    TIM_CCMR1: 0x18,
    TIM_CCMR2: 0x1C,
    TIM_CCER:  0x20,
    TIM_CNT:   0x24,
    TIM_PSC:   0x28,
    TIM_ARR:   0x2C,
    TIM_RCR:   0x30,
    TIM_CCR1:  0x34,
    TIM_CCR2:  0x38,
    TIM_CCR3:  0x3C,
    TIM_CCR4:  0x40,
    TIM_BDTR:  0x44,
    TIM_DCR:   0x48,

    TIM_CHANNEL_1:   0,
    TIM_CHANNEL_2:   4,
    TIM_CHANNEL_3:   8,
    TIM_CHANNEL_4:   12,
    TIM_CHANNEL_ALL: 0x3C,
    TIM_OCMODE_TIMING:   0x00,
    TIM_OCMODE_ACTIVE:   0x10,
    TIM_OCMODE_INACTIVE: 0x20,
    TIM_OCMODE_TOGGLE:   0x30,
    TIM_OCMODE_PWM1:     0x60,
    TIM_OCMODE_PWM2:     0x70,
    TIM_OCPOLARITY_HIGH: 0x00,
    TIM_OCPOLARITY_LOW:  0x02,
    TIM_COUNTERMODE_UP:  0x00,
    TIM_COUNTERMODE_DOWN: 0x10,
    TIM_CLOCKDIVISION_DIV1: 0x00,
    TIM_AUTORELOAD_PRELOAD_DISABLE: 0x00,
    TIM_AUTORELOAD_PRELOAD_ENABLE:  0x80,

    // SPI
    SPI1_BASE:  0x40013000,
    SPI2_BASE:  0x40003800,
    SPI3_BASE:  0x40003C00,
    SPI4_BASE:  0x40013400,
    SPI1: 'SPI1',
    SPI2: 'SPI2',
    SPI3: 'SPI3',
    SPI4: 'SPI4',
    SPI_CR1:    0x00,
    SPI_CR2:    0x04,
    SPI_SR:     0x08,
    SPI_DR:     0x0C,
    SPI_CRCPR:  0x10,
    SPI_RXCRCR: 0x14,
    SPI_TXCRCR: 0x18,

    SPI_MODE_SLAVE:  0x0000,
    SPI_MODE_MASTER: 0x0104,
    SPI_DIRECTION_2LINES: 0x0000,
    SPI_DATASIZE_8BIT:  0x0000,
    SPI_DATASIZE_16BIT: 0x0800,
    SPI_POLARITY_LOW:   0x0000,
    SPI_POLARITY_HIGH:  0x0002,
    SPI_PHASE_1EDGE:    0x0000,
    SPI_PHASE_2EDGE:    0x0001,
    SPI_NSS_SOFT:       0x0200,
    SPI_NSS_HARD_OUTPUT: 0x0004,
    SPI_BAUDRATEPRESCALER_2:   0x00,
    SPI_BAUDRATEPRESCALER_4:   0x08,
    SPI_BAUDRATEPRESCALER_8:   0x10,
    SPI_BAUDRATEPRESCALER_16:  0x18,
    SPI_BAUDRATEPRESCALER_32:  0x20,
    SPI_BAUDRATEPRESCALER_64:  0x28,
    SPI_BAUDRATEPRESCALER_128: 0x30,
    SPI_BAUDRATEPRESCALER_256: 0x38,
    SPI_FIRSTBIT_MSB: 0x00,
    SPI_FIRSTBIT_LSB: 0x80,

    // I2C
    I2C1_BASE:  0x40005400,
    I2C2_BASE:  0x40005800,
    I2C3_BASE:  0x40005C00,
    I2C1: 'I2C1',
    I2C2: 'I2C2',
    I2C3: 'I2C3',
    I2C_CR1:    0x00,
    I2C_CR2:    0x04,
    I2C_OAR1:   0x08,
    I2C_OAR2:   0x0C,
    I2C_DR:     0x10,
    I2C_SR1:    0x14,
    I2C_SR2:    0x18,
    I2C_CCR:    0x1C,
    I2C_TRISE:  0x20,

    I2C_DUTYCYCLE_2:    0x0000,
    I2C_DUTYCYCLE_16_9: 0x4000,
    I2C_ADDRESSINGMODE_7BIT:  1,
    I2C_ADDRESSINGMODE_10BIT: 2,
    I2C_MEMADD_SIZE_8BIT:  1,
    I2C_MEMADD_SIZE_16BIT: 2,

    // RTC, RNG, IWDG, CRC
    RTC_BASE:  0x40002800,
    RTC: 'RTC',
    RTC_FORMAT_BIN: 0,
    RTC_FORMAT_BCD: 1,
    RTC_HOURFORMAT_24: 0x00,
    RTC_HOURFORMAT_12: 0x40,

    RNG_BASE:  0x50060800,
    RNG: 'RNG',
    RNG_SR_DRDY: (1 << 0),
    RNG_CR_RNGEN: (1 << 2),

    IWDG_BASE: 0x40003000,
    IWDG: 'IWDG',
    IWDG_PRESCALER_4:   0,
    IWDG_PRESCALER_8:   1,
    IWDG_PRESCALER_16:  2,
    IWDG_PRESCALER_32:  3,
    IWDG_PRESCALER_64:  4,
    IWDG_PRESCALER_128: 5,
    IWDG_PRESCALER_256: 6,

    CRC_BASE: 0x40023000,
    CRC: 'CRC',

    // SysTick
    SYSTICK_BASE: 0xE000E010,
    SysTick_CSR:  0xE000E010,
    SysTick_RVR:  0xE000E014,
    SysTick_CVR:  0xE000E018,

    // RCC Clock Enable Bits
    RCC_AHB1ENR_GPIOAEN: (1 << 0),
    RCC_AHB1ENR_GPIOBEN: (1 << 1),
    RCC_AHB1ENR_GPIOCEN: (1 << 2),
    RCC_AHB1ENR_GPIODEN: (1 << 3),
    RCC_AHB1ENR_GPIOEEN: (1 << 4),
    RCC_AHB1ENR_GPIOFEN: (1 << 5),
    RCC_AHB1ENR_GPIOGEN: (1 << 6),
    RCC_AHB1ENR_GPIOHEN: (1 << 7),
    RCC_AHB1ENR_GPIOIEN: (1 << 8),
    RCC_AHB1ENR_GPIOJEN: (1 << 9),
    RCC_AHB1ENR_GPIOKEN: (1 << 10),
    RCC_AHB1ENR_CRCEN:   (1 << 12),
    RCC_AHB1ENR_DMA1EN:  (1 << 21),
    RCC_AHB1ENR_DMA2EN:  (1 << 22),

    RCC_AHB2ENR_RNGEN:   (1 << 6),

    RCC_APB1ENR_TIM2EN:   (1 << 0),
    RCC_APB1ENR_TIM3EN:   (1 << 1),
    RCC_APB1ENR_TIM4EN:   (1 << 2),
    RCC_APB1ENR_TIM5EN:   (1 << 3),
    RCC_APB1ENR_TIM6EN:   (1 << 4),
    RCC_APB1ENR_TIM7EN:   (1 << 5),
    RCC_APB1ENR_TIM12EN:  (1 << 6),
    RCC_APB1ENR_TIM13EN:  (1 << 7),
    RCC_APB1ENR_TIM14EN:  (1 << 8),
    RCC_APB1ENR_SPI2EN:   (1 << 14),
    RCC_APB1ENR_SPI3EN:   (1 << 15),
    RCC_APB1ENR_USART2EN: (1 << 17),
    RCC_APB1ENR_USART3EN: (1 << 18),
    RCC_APB1ENR_UART4EN:  (1 << 19),
    RCC_APB1ENR_UART5EN:  (1 << 20),
    RCC_APB1ENR_I2C1EN:   (1 << 21),
    RCC_APB1ENR_I2C2EN:   (1 << 22),
    RCC_APB1ENR_I2C3EN:   (1 << 23),
    RCC_APB1ENR_PWREN:    (1 << 28),
    RCC_APB1ENR_DACEN:    (1 << 29),

    RCC_APB2ENR_TIM1EN:   (1 << 0),
    RCC_APB2ENR_TIM8EN:   (1 << 1),
    RCC_APB2ENR_USART1EN: (1 << 4),
    RCC_APB2ENR_USART6EN: (1 << 5),
    RCC_APB2ENR_ADC1EN:   (1 << 8),
    RCC_APB2ENR_ADC2EN:   (1 << 9),
    RCC_APB2ENR_ADC3EN:   (1 << 10),
    RCC_APB2ENR_SPI1EN:   (1 << 12),
    RCC_APB2ENR_SPI4EN:   (1 << 13),
    RCC_APB2ENR_SYSCFGEN: (1 << 14),
    RCC_APB2ENR_TIM9EN:   (1 << 16),
    RCC_APB2ENR_TIM10EN:  (1 << 17),
    RCC_APB2ENR_TIM11EN:  (1 << 18),

    GPIO_PIN_0:   (1 << 0),
    GPIO_PIN_1:   (1 << 1),
    GPIO_PIN_2:   (1 << 2),
    GPIO_PIN_3:   (1 << 3),
    GPIO_PIN_4:   (1 << 4),
    GPIO_PIN_5:   (1 << 5),
    GPIO_PIN_6:   (1 << 6),
    GPIO_PIN_7:   (1 << 7),
    GPIO_PIN_8:   (1 << 8),
    GPIO_PIN_9:   (1 << 9),
    GPIO_PIN_10:  (1 << 10),
    GPIO_PIN_11:  (1 << 11),
    GPIO_PIN_12:  (1 << 12),
    GPIO_PIN_13:  (1 << 13),
    GPIO_PIN_14:  (1 << 14),
    GPIO_PIN_15:  (1 << 15),
    GPIO_PIN_ALL: 0xFFFF,
    GPIO_PIN_All: 0xFFFF,

    GPIO_MODE_INPUT:           0x00,
    GPIO_MODE_OUTPUT:          0x01,
    GPIO_MODE_OUTPUT_PP:       0x01,
    GPIO_MODE_OUTPUT_OD:       0x11,
    GPIO_MODE_AF:              0x02,
    GPIO_MODE_AF_PP:           0x02,
    GPIO_MODE_AF_OD:           0x12,
    GPIO_MODE_ANALOG:          0x03,
    GPIO_MODE_IT_RISING:         0x10110000,
    GPIO_MODE_IT_FALLING:        0x10210000,
    GPIO_MODE_IT_RISING_FALLING: 0x10310000,

    GPIO_NOPULL:   0x00,
    GPIO_PULLUP:   0x01,
    GPIO_PULLDOWN: 0x02,

    GPIO_SPEED_LOW:            0x00,
    GPIO_SPEED_MEDIUM:         0x01,
    GPIO_SPEED_HIGH:           0x02,
    GPIO_SPEED_VERY_HIGH:      0x03,
    GPIO_SPEED_FREQ_LOW:       0x00,
    GPIO_SPEED_FREQ_MEDIUM:    0x01,
    GPIO_SPEED_FREQ_HIGH:      0x02,
    GPIO_SPEED_FREQ_VERY_HIGH: 0x03,

    GPIO_AF0_RTC_50Hz: 0,
    GPIO_AF1_TIM1: 1, GPIO_AF1_TIM2: 1,
    GPIO_AF2_TIM3: 2, GPIO_AF2_TIM4: 2, GPIO_AF2_TIM5: 2,
    GPIO_AF3_TIM9: 3, GPIO_AF3_TIM10: 3,
    GPIO_AF4_I2C1: 4, GPIO_AF4_I2C2: 4, GPIO_AF4_I2C3: 4,
    GPIO_AF5_SPI1: 5, GPIO_AF5_SPI2: 5, GPIO_AF5_SPI3: 5, GPIO_AF5_SPI4: 5,
    GPIO_AF7_USART1: 7, GPIO_AF7_USART2: 7, GPIO_AF7_USART3: 7,
    GPIO_AF8_UART4: 8, GPIO_AF8_UART5: 8, GPIO_AF8_USART6: 8,
    GPIO_AF11_ETH: 11,

    GPIO_PIN_RESET: 0,
    GPIO_PIN_SET:   1,

    USART_CR1_UE:     (1 << 13),
    USART_CR1_RXNEIE: (1 << 5),
    USART_CR1_TXEIE:  (1 << 7),
    USART_CR1_TE:     (1 << 3),
    USART_CR1_RE:     (1 << 2),
    USART_SR_TXE:     (1 << 7),
    USART_SR_TC:      (1 << 6),
    USART_SR_RXNE:    (1 << 5),
    USART_ISR_TXE:    (1 << 7),
    USART_ISR_TC:     (1 << 6),
    USART_ISR_RXNE:   (1 << 5),

    ADC_CR2_ADON:    (1 << 0),
    ADC_CR2_CONT:    (1 << 1),
    ADC_CR2_SWSTART: (1 << 30),
    ADC_SR_EOC:      (1 << 1),
    ADC_SR_STRT:     (1 << 4),

    TIM_CR1_CEN:    (1 << 0),
    TIM_CR1_ARPE:   (1 << 7),
    TIM_DIER_UIE:   (1 << 0),
    TIM_SR_UIF:     (1 << 0),
    TIM_EGR_UG:     (1 << 0),

    SPI_CR1_SPE:    (1 << 6),
    SPI_SR_TXE:     (1 << 1),
    SPI_SR_RXNE:    (1 << 0),
    SPI_SR_BSY:     (1 << 7),

    I2C_CR1_PE:     (1 << 0),
    I2C_CR1_START:  (1 << 8),
    I2C_CR1_STOP:   (1 << 9),
    I2C_CR1_ACK:    (1 << 10),
    I2C_SR1_TXE:    (1 << 7),
    I2C_SR1_RXNE:   (1 << 6),
    I2C_SR1_BTF:    (1 << 2),
    I2C_SR1_ADDR:   (1 << 1),
    I2C_SR1_SB:     (1 << 0),
    I2C_SR2_BUSY:   (1 << 1),

    // Ethernet MAC, DMA and LAN8742A PHY
    ETH_BASE: 0x40028000,
    ETH: 0x40028000,
    ETH_MACCR: 0x0000,
    ETH_MACFFR: 0x0004,
    ETH_MACHTHR: 0x0008,
    ETH_MACHTLR: 0x000C,
    ETH_MACMIIAR: 0x0010,
    ETH_MACMIIDR: 0x0014,
    ETH_MACFCR: 0x0018,
    ETH_MACVLANTR: 0x001C,
    ETH_DMABMR: 0x1000,
    ETH_DMATPDR: 0x1004,
    ETH_DMARPDR: 0x1008,
    ETH_DMARDLAR: 0x100C,
    ETH_DMATDLAR: 0x1010,
    ETH_DMASR: 0x1014,
    ETH_DMAOMR: 0x1018,
    ETH_DMAIER: 0x101C,

    RCC_AHB1ENR_ETHMACEN:    (1 << 25),
    RCC_AHB1ENR_ETHMACTXEN:  (1 << 26),
    RCC_AHB1ENR_ETHMACRXEN:  (1 << 27),
    RCC_AHB1ENR_ETHMACPTPEN: (1 << 28),

    ETH_AUTONEGOTIATION_ENABLE: 0x00000001,
    ETH_AUTONEGOTIATION_DISABLE: 0x00000000,
    ETH_SPEED_10M: 0x00000000,
    ETH_SPEED_100M: 0x00004000,
    ETH_MODE_FULLDUPLEX: 0x00000800,
    ETH_MODE_HALFDUPLEX: 0x00000000,
    ETH_CHECKSUM_BY_HARDWARE: 0x00000400,
    ETH_MEDIA_INTERFACE_RMII: 0x00000001,

    PHY_LAN8742A_ADDRESS: 0x00,
    LAN8742A_PHY_ADDRESS: 0x00,
    PHY_BCR: 0x00,
    PHY_BSR: 0x01,
    PHY_LINKED_STATUS: 0x0004,
    PHY_AUTONEGO_COMPLETE: 0x0020,
    PHY_RESET: 0x8000,
    PHY_POWERDOWN: 0x0800,
    PHY_ISOLATE: 0x0400,
    PHY_RESTART_AUTONEGOTIATION: 0x0200,

    HAL_ETH_STATE_RESET: 0x00,
    HAL_ETH_STATE_READY: 0x01,
    HAL_ETH_STATE_BUSY: 0x02,
    HAL_ETH_STATE_BUSY_TX: 0x12,
    HAL_ETH_STATE_BUSY_RX: 0x22,
    HAL_ETH_STATE_ERROR: 0x04,

    ETH_SUCCESS: 0,
    ETH_ERROR: 1,

    TS_OK: 0,
    TS_ERROR: 1,
    TS_TIMEOUT: 2,
    TS_DEVICE_NOT_FOUND: 3,

    BUTTON_USER: 0,
    BUTTON_KEY: 0,
    BUTTON_MODE_GPIO: 0,
    BUTTON_MODE_EXTI: 1,

    FR_OK: 0,
    FR_DISK_ERR: 1,
    FR_INT_ERR: 2,
    FR_NOT_READY: 3,
    FR_NO_FILE: 4,
    FR_NO_PATH: 5,
    FA_READ: 0x01,
    FA_WRITE: 0x02,
    FA_OPEN_EXISTING: 0x00,
    FA_CREATE_NEW: 0x04,
    FA_CREATE_ALWAYS: 0x08,
    FA_OPEN_ALWAYS: 0x10,

    MSD_OK: 0,
    MSD_ERROR: 1,
    MSD_ERROR_SD_NOT_PRESENT: 2,

    HAL_TIM_STATE_RESET: 0,
    HAL_TIM_STATE_READY: 1,
    HAL_TIM_STATE_BUSY: 2,
    HAL_TIM_STATE_TIMEOUT: 3,
    HAL_TIM_STATE_ERROR: 4,

    TIM1: 'TIM1', TIM2: 'TIM2', TIM3: 'TIM3', TIM4: 'TIM4',
    TIM5: 'TIM5', TIM6: 'TIM6', TIM7: 'TIM7', TIM8: 'TIM8',
    TIM9: 'TIM9', TIM10: 'TIM10', TIM11: 'TIM11', TIM12: 'TIM12',
    TIM13: 'TIM13', TIM14: 'TIM14',
  },

  transpile: (function () {
    var GPIO_BASES = {
      GPIOA: 0x40020000, GPIOB: 0x40020400, GPIOC: 0x40020800,
      GPIOD: 0x40020C00, GPIOE: 0x40021000, GPIOF: 0x40021400,
      GPIOG: 0x40021800, GPIOH: 0x40021C00, GPIOI: 0x40022000,
      GPIOJ: 0x40022400, GPIOK: 0x40022800,
    };

    var PERIPH_BASES = {
      GPIOA: 0x40020000, GPIOB: 0x40020400, GPIOC: 0x40020800,
      GPIOD: 0x40020C00, GPIOE: 0x40021000, GPIOF: 0x40021400,
      GPIOG: 0x40021800, GPIOH: 0x40021C00, GPIOI: 0x40022000,
      GPIOJ: 0x40022400, GPIOK: 0x40022800,
      RCC: 0x40023800, FLASH_R: 0x40023C00,
      SYSCFG: 0x40013800, EXTI: 0x40013C00,
      USART1: 0x40011000, USART2: 0x40004400, USART3: 0x40004800,
      UART4: 0x40004C00, UART5: 0x40005000, USART6: 0x40011400,
      ADC1: 0x40012000, ADC2: 0x40012400, ADC3: 0x40012800,
      DAC: 0x40007400, DAC1: 0x40007400,
      TIM1: 0x40010000, TIM2: 0x40000000, TIM3: 0x40000400,
      TIM4: 0x40000800, TIM5: 0x40000C00, TIM6: 0x40001000,
      TIM7: 0x40001400, TIM8: 0x40010400, TIM9: 0x40014000,
      TIM10: 0x40014400, TIM11: 0x40014800, TIM12: 0x40001800,
      TIM13: 0x40001C00, TIM14: 0x40002000,
      SPI1: 0x40013000, SPI2: 0x40003800, SPI3: 0x40003C00, SPI4: 0x40013400,
      I2C1: 0x40005400, I2C2: 0x40005800, I2C3: 0x40005C00,
      RTC: 0x40002800, IWDG: 0x40003000, CRC: 0x40023000, RNG: 0x50060800,
      ETH: 0x40028000,
      SYSTICK: 0xE000E010,
      SysTick: 0xE000E010,
    };

    var GPIO_REGS = {
      MODER: 0x00, OTYPER: 0x04, OSPEEDR: 0x08, PUPDR: 0x0C,
      IDR: 0x10, ODR: 0x14, BSRR: 0x18, LCKR: 0x1C, AFRL: 0x20, AFRH: 0x24,
    };

    var RCC_REGS = {
      CR: 0x00, PLLCFGR: 0x04, CFGR: 0x08, CIR: 0x0C,
      AHB1RSTR: 0x10, AHB2RSTR: 0x14, AHB3RSTR: 0x18,
      APB1RSTR: 0x20, APB2RSTR: 0x24,
      AHB1ENR: 0x30, AHB2ENR: 0x34, AHB3ENR: 0x38,
      APB1ENR: 0x40, APB2ENR: 0x44,
      AHB1LPENR: 0x50, APB1LPENR: 0x58, APB2LPENR: 0x5C,
      BDCR: 0x70, CSR: 0x74, SSCGR: 0x80, PLLI2SCFGR: 0x84,
    };

    var EXTI_REGS = {
      IMR: 0x00, EMR: 0x04, RTSR: 0x08, FTSR: 0x0C, SWIER: 0x10, PR: 0x14,
    };

    var SYSCFG_REGS = {
      MEMRMP: 0x00, PMC: 0x04, EXTICR1: 0x08, EXTICR2: 0x0C, EXTICR3: 0x10, EXTICR4: 0x14,
    };

    var USART_REGS = {
      SR: 0x00, DR: 0x04, BRR: 0x08, CR1: 0x0C, CR2: 0x10, CR3: 0x14, GTPR: 0x18,
      ISR: 0x1C, ICR: 0x20, RDR: 0x24, TDR: 0x28,
    };

    var ADC_REGS = {
      SR: 0x00, CR1: 0x04, CR2: 0x08,
      SMPR1: 0x0C, SMPR2: 0x10,
      JOFR1: 0x14, JOFR2: 0x18, JOFR3: 0x1C, JOFR4: 0x20,
      HTR: 0x24, LTR: 0x28,
      SQR1: 0x2C, SQR2: 0x30, SQR3: 0x34, JSQR: 0x38,
      JDR1: 0x3C, JDR2: 0x40, JDR3: 0x44, JDR4: 0x48,
      DR: 0x4C, CCR: 0x300,
    };

    var DAC_REGS = {
      CR: 0x00, SWTRIGR: 0x04,
      DHR12R1: 0x08, DHR12L1: 0x0C, DHR8R1: 0x10,
      DHR12R2: 0x14, DHR12L2: 0x18, DHR8R2: 0x1C,
      DHR12RD: 0x20, DHR12LD: 0x24, DHR8RD: 0x28,
      DOR1: 0x2C, DOR2: 0x30, SR: 0x34,
    };

    var TIM_REGS = {
      CR1: 0x00, CR2: 0x04, SMCR: 0x08, DIER: 0x0C, SR: 0x10, EGR: 0x14,
      CCMR1: 0x18, CCMR2: 0x1C, CCER: 0x20, CNT: 0x24, PSC: 0x28, ARR: 0x2C,
      RCR: 0x30, CCR1: 0x34, CCR2: 0x38, CCR3: 0x3C, CCR4: 0x40, BDTR: 0x44, DCR: 0x48,
    };

    var SPI_REGS = {
      CR1: 0x00, CR2: 0x04, SR: 0x08, DR: 0x0C, CRCPR: 0x10, RXCRCR: 0x14, TXCRCR: 0x18,
    };

    var I2C_REGS = {
      CR1: 0x00, CR2: 0x04, OAR1: 0x08, OAR2: 0x0C, DR: 0x10,
      SR1: 0x14, SR2: 0x18, CCR: 0x1C, TRISE: 0x20,
    };

    var RTC_REGS = {
      TR: 0x00, DR: 0x04, CR: 0x08, ISR: 0x0C, PRER: 0x10, WPR: 0x24,
    };

    var RNG_REGS = {
      CR: 0x00, SR: 0x04, DR: 0x08,
    };

    var IWDG_REGS = {
      KR: 0x00, PR: 0x04, RLR: 0x08, SR: 0x0C,
    };

    var CRC_REGS = {
      DR: 0x00, IDR: 0x04, CR: 0x08, INIT: 0x10, POL: 0x14,
    };

    var SYSTICK_REGS = {
      CTRL: 0x00, LOAD: 0x04, VAL: 0x08, CALIB: 0x0C,
    };

    var ETH_REGS = {
      MACCR: 0x00, MACFFR: 0x04, MACHTHR: 0x08, MACHTLR: 0x0C,
      MACMIIAR: 0x10, MACMIIDR: 0x14, MACFCR: 0x18, MACVLANTR: 0x1C,
      DMABMR: 0x1000, DMATPDR: 0x1004, DMARPDR: 0x1008, DMARDLAR: 0x100C,
      DMATDLAR: 0x1010, DMASR: 0x1014, DMAOMR: 0x1018, DMAIER: 0x101C,
    };

    var PERIPH_TYPE = {};
    Object.keys(GPIO_BASES).forEach(function (n) { PERIPH_TYPE[n] = 'GPIO'; });
    PERIPH_TYPE.RCC = 'RCC';
    PERIPH_TYPE.FLASH_R = 'FLASH';
    PERIPH_TYPE.EXTI = 'EXTI';
    PERIPH_TYPE.SYSCFG = 'SYSCFG';
    PERIPH_TYPE.DAC = 'DAC';
    PERIPH_TYPE.DAC1 = 'DAC';
    PERIPH_TYPE.RTC = 'RTC';
    PERIPH_TYPE.RNG = 'RNG';
    PERIPH_TYPE.IWDG = 'IWDG';
    PERIPH_TYPE.CRC = 'CRC';
    Object.keys(PERIPH_BASES).forEach(function (n) {
      if (n.match(/^USART|^UART/)) PERIPH_TYPE[n] = 'USART';
      if (n.match(/^ADC/)) PERIPH_TYPE[n] = 'ADC';
      if (n.match(/^TIM/)) PERIPH_TYPE[n] = 'TIM';
      if (n.match(/^SPI/)) PERIPH_TYPE[n] = 'SPI';
      if (n.match(/^I2C/)) PERIPH_TYPE[n] = 'I2C';
      if (n === 'ETH') PERIPH_TYPE[n] = 'ETH';
      if (n === 'SYSTICK' || n === 'SysTick') PERIPH_TYPE[n] = 'SYSTICK';
    });

    var PERIPH_REGS = {
      GPIO: GPIO_REGS,
      RCC: RCC_REGS,
      EXTI: EXTI_REGS,
      SYSCFG: SYSCFG_REGS,
      USART: USART_REGS,
      ADC: ADC_REGS,
      DAC: DAC_REGS,
      TIM: TIM_REGS,
      SPI: SPI_REGS,
      I2C: I2C_REGS,
      RTC: RTC_REGS,
      RNG: RNG_REGS,
      IWDG: IWDG_REGS,
      CRC: CRC_REGS,
      ETH: ETH_REGS,
      SYSTICK: SYSTICK_REGS,
    };

    var PF_ADDR = {};
    var allFieldNames = {};
    Object.keys(PERIPH_BASES).forEach(function (pName) {
      var type = PERIPH_TYPE[pName];
      var regs = PERIPH_REGS[type];
      if (!regs) return;
      var base = PERIPH_BASES[pName];
      Object.keys(regs).forEach(function (fName) {
        PF_ADDR[pName + '->' + fName] = (base + regs[fName]) >>> 0;
        allFieldNames[fName] = true;
      });
    });

    var periphNames = Object.keys(PERIPH_BASES).sort(function (a, b) { return b.length - a.length; });
    var fieldNames = Object.keys(allFieldNames).sort(function (a, b) { return b.length - a.length; });
    var periphPat = '(' + periphNames.join('|') + ')';
    var fieldPat = '(' + fieldNames.join('|') + ')';
    var periphFieldPat = periphPat + '->' + fieldPat;

    function _pfx(periph, field) {
      var key = periph + '->' + field;
      var addr = PF_ADDR[key];
      if (addr === undefined) return '0x0';
      return '0x' + addr.toString(16);
    }

    var rules = [];

    // Strip C numeric literal suffixes (3.3f -> 3.3, 1000UL -> 1000)
    rules.push([/\b(\d+\.\d+|\.\d+)[fFlL]\b/g, '$1']);
    rules.push([/\b(0x[0-9A-Fa-f]+|\d+)[uUlL]{1,3}\b/g, '$1']);

    // Strip C pointer casts commonly used in STM32 HAL calls before type/arg passes
    rules.push([/\(\s*(?:const\s+)?(?:uint8_t|uint16_t|uint32_t|int8_t|int16_t|int32_t|char|void)\s*\*+\s*\)\s*/g, '']);
    // Strip HAL_StatusTypeDef return type on user functions / variables
    rules.push([/\bHAL_StatusTypeDef\s+(\w+)\s*;/g, 'let $1 = 0;']);
    rules.push([/\bHAL_StatusTypeDef\s+(\w+)\s*=/g, 'let $1 =']);

    // memset(&struct, 0, sizeof(struct)) -> clear object properties
    rules.push([/\bmemset\s*\(\s*&?\s*(\w+)\s*,\s*0\s*,\s*sizeof\s*\([^)]*\)\s*\)\s*;/g,
      'for (let _mk in $1) { delete $1[_mk]; }']);

    // Generic HAL / BSP HandleTypeDef / InitTypeDef declarations (supports optional `= {0}` or `= {...}`)
    rules.push([/\bGPIO_InitTypeDef\s+(\w+)\s*(?:=\s*\{[^}]*\})?\s*;/g, 'let $1 = {};']);
    rules.push([/\bUART_HandleTypeDef\s+(\w+)\s*(?:=\s*\{[^}]*\})?\s*;/g, 'let $1 = { Instance: "USART1", State: 1, Init: {} };']);
    rules.push([/\bUSART_HandleTypeDef\s+(\w+)\s*(?:=\s*\{[^}]*\})?\s*;/g, 'let $1 = { Instance: "USART1", State: 1, Init: {} };']);
    rules.push([/\bADC_HandleTypeDef\s+(\w+)\s*(?:=\s*\{[^}]*\})?\s*;/g, 'let $1 = { Instance: "ADC1", State: 1, Init: {} };']);
    rules.push([/\bADC_ChannelConfTypeDef\s+(\w+)\s*(?:=\s*\{[^}]*\})?\s*;/g, 'let $1 = {};']);
    rules.push([/\bDAC_HandleTypeDef\s+(\w+)\s*(?:=\s*\{[^}]*\})?\s*;/g, 'let $1 = { Instance: "DAC", State: 1, Init: {} };']);
    rules.push([/\bDAC_ChannelConfTypeDef\s+(\w+)\s*(?:=\s*\{[^}]*\})?\s*;/g, 'let $1 = {};']);
    rules.push([/\bSPI_HandleTypeDef\s+(\w+)\s*(?:=\s*\{[^}]*\})?\s*;/g, 'let $1 = { Instance: "SPI1", State: 1, Init: {} };']);
    rules.push([/\bI2C_HandleTypeDef\s+(\w+)\s*(?:=\s*\{[^}]*\})?\s*;/g, 'let $1 = { Instance: "I2C1", State: 1, Init: {} };']);
    rules.push([/\bTIM_HandleTypeDef\s+(\w+)\s*(?:=\s*\{[^}]*\})?\s*;/g, 'let $1 = { Instance: "TIM2", Init: { Prescaler: 10799, Period: 9999 } };']);
    rules.push([/\bTIM_Base_InitTypeDef\s+(\w+)\s*(?:=\s*\{[^}]*\})?\s*;/g, 'let $1 = {};']);
    rules.push([/\bTIM_OC_InitTypeDef\s+(\w+)\s*(?:=\s*\{[^}]*\})?\s*;/g, 'let $1 = {};']);
    rules.push([/\bTIM_ClockConfigTypeDef\s+(\w+)\s*(?:=\s*\{[^}]*\})?\s*;/g, 'let $1 = {};']);
    rules.push([/\bTIM_MasterConfigTypeDef\s+(\w+)\s*(?:=\s*\{[^}]*\})?\s*;/g, 'let $1 = {};']);
    rules.push([/\bRTC_HandleTypeDef\s+(\w+)\s*(?:=\s*\{[^}]*\})?\s*;/g, 'let $1 = { Instance: "RTC", State: 1, Init: {} };']);
    rules.push([/\bRTC_TimeTypeDef\s+(\w+)\s*(?:=\s*\{[^}]*\})?\s*;/g, 'let $1 = { Hours: 12, Minutes: 0, Seconds: 0 };']);
    rules.push([/\bRTC_DateTypeDef\s+(\w+)\s*(?:=\s*\{[^}]*\})?\s*;/g, 'let $1 = { WeekDay: 1, Month: 1, Date: 1, Year: 26 };']);
    rules.push([/\bRNG_HandleTypeDef\s+(\w+)\s*(?:=\s*\{[^}]*\})?\s*;/g, 'let $1 = { Instance: "RNG", State: 1 };']);
    rules.push([/\bIWDG_HandleTypeDef\s+(\w+)\s*(?:=\s*\{[^}]*\})?\s*;/g, 'let $1 = { Instance: "IWDG", Init: {} };']);
    rules.push([/\bCRC_HandleTypeDef\s+(\w+)\s*(?:=\s*\{[^}]*\})?\s*;/g, 'let $1 = { Instance: "CRC", State: 1 };']);
    rules.push([/\bDMA_HandleTypeDef\s+(\w+)\s*(?:=\s*\{[^}]*\})?\s*;/g, 'let $1 = {};']);
    rules.push([/\bETH_HandleTypeDef\s+(\w+)\s*(?:=\s*\{[^}]*\})?\s*;/g, 'let $1 = { Instance: "ETH", State: 0, Init: {} };']);
    rules.push([/\bETH_InitTypeDef\s+(\w+)\s*(?:=\s*\{[^}]*\})?\s*;/g, 'let $1 = {};']);
    rules.push([/\bETH_DMADescTypeDef\s+(\w+)\s*(?:=\s*\{[^}]*\})?\s*;/g, 'let $1 = {};']);
    rules.push([/\bTS_StateTypeDef\s+(\w+)\s*(?:=\s*\{[^}]*\})?\s*;/g, 'let $1 = { touchDetected: 0, touchX: [0], touchY: [0], x: 0, y: 0 };']);
    rules.push([/\bFATFS\s+(\w+)\s*(?:=\s*\{[^}]*\})?\s*;/g, 'let $1 = {};']);
    rules.push([/\bFIL\s+(\w+)\s*(?:=\s*\{[^}]*\})?\s*;/g, 'let $1 = { _name: "", _pos: 0 };']);
    rules.push([/\bFRESULT\s+(\w+)\s*(?:=\s*[^;]+)?\s*;/g, 'let $1 = 0;']);
    rules.push([/\bUINT\s+(\w+)\s*(?:=\s*[^;]+)?\s*;/g, 'let $1 = 0;']);

    // Delays
    rules.push([/\bdelay_ms\s*\(/g, 'await delay(']);
    rules.push([/\bdelay_us\s*\(/g, 'await delayMicroseconds(']);
    rules.push([/\bHAL_Delay\s*\(/g, 'await _hal_delay(']);

    // Bare printf(...) on STM32 -> Serial Monitor
    rules.push([/(?<!\.)\bprintf\s*\(/g, '_stm32_printf(']);

    // System & RCC Clock Enables
    rules.push([/\bHAL_Init\s*\(/g, '_hal_init(']);
    rules.push([/\bSystemClock_Config\s*\(/g, '_hal_systemClockConfig(']);
    rules.push([/\b__HAL_RCC_[A-Z0-9_]+_CLK_(?:ENABLE|DISABLE)\s*\(\s*\)/g, '_clkEnable()']);
    rules.push([/\b__HAL_RCC_RTC_(?:ENABLE|DISABLE)\s*\(\s*\)/g, '_clkEnable()']);

    // GPIO & EXTI & NVIC
    rules.push([/\bHAL_GPIO_WritePin\s*\(/g, '_hal_gpioWrite(']);
    rules.push([/\bHAL_GPIO_ReadPin\s*\(/g, '_hal_gpioRead(']);
    rules.push([/\bHAL_GPIO_TogglePin\s*\(/g, '_hal_gpioToggle(']);
    rules.push([/\bHAL_GPIO_Init\s*\(/g, '_hal_gpioInit(']);
    rules.push([/\bHAL_GPIO_DeInit\s*\(/g, '_noop(']);
    rules.push([/\bHAL_GPIO_EXTI_IRQHandler\s*\(/g, '_hal_gpioExtiIrqHandler(']);
    rules.push([/\b__HAL_GPIO_EXTI_GET_IT\s*\(/g, '_hal_gpioExtiGetIt(']);
    rules.push([/\b__HAL_GPIO_EXTI_CLEAR_IT\s*\(/g, '_hal_gpioExtiClearIt(']);
    rules.push([/\bHAL_NVIC_SetPriority\s*\(/g, '_noop(']);
    rules.push([/\bHAL_NVIC_EnableIRQ\s*\(/g, '_hal_nvicEnableIrq(']);
    rules.push([/\bHAL_NVIC_DisableIRQ\s*\(/g, '_hal_nvicDisableIrq(']);
    rules.push([/\bHAL_NVIC_SystemReset\s*\(\s*\)/g, '_hal_nvicSystemReset()']);

    // Scalar `&outVar` reference wrappers BEFORE simulator strips `&`
    rules.push([/\bHAL_RNG_GenerateRandomNumber\s*\(\s*([^,]+)\s*,\s*&\s*(\w+)\s*\)/g,
      '((__r) => { const __st = _hal_rngGenerate($1, __r); $2 = __r.value; return __st; })({ value: $2 })']);
    rules.push([/\bHAL_ETH_ReadPHYRegister\s*\(\s*([^,]+)\s*,\s*([^,]+)\s*,\s*&\s*(\w+)\s*\)/g,
      '((__r) => { const __st = _hal_ethReadPHYRegister($1, $2, __r); $3 = __r.value; return __st; })({ value: $3 })']);
    rules.push([/\bHAL_I2C_Mem_Read\s*\(\s*([^,]+)\s*,\s*([^,]+)\s*,\s*([^,]+)\s*,\s*([^,]+)\s*,\s*&\s*(\w+)\s*,\s*([^,]+)\s*,\s*([^)]+)\)/g,
      '((__r) => { const __st = _hal_i2cMemRead($1, $2, $3, $4, __r, $6, $7); $5 = __r.value; return __st; })({ value: $5 })']);
    rules.push([/\bHAL_I2C_Master_Receive\s*\(\s*([^,]+)\s*,\s*([^,]+)\s*,\s*&\s*(\w+)\s*,\s*([^,]+)\s*,\s*([^)]+)\)/g,
      '((__r) => { const __st = _hal_i2cMasterReceive($1, $2, __r, $4, $5); $3 = __r.value; return __st; })({ value: $3 })']);
    rules.push([/\bHAL_UART_Receive\s*\(\s*([^,]+)\s*,\s*&\s*(\w+)\s*,\s*([^,]+)\s*,\s*([^)]+)\)/g,
      '(await (async (__r) => { const __st = await _hal_uartReceive($1, __r, $3, $4); $2 = __r.value; return __st; })({ value: $2 }))']);
    rules.push([/\bHAL_SPI_Receive\s*\(\s*([^,]+)\s*,\s*&\s*(\w+)\s*,\s*([^,]+)\s*,\s*([^)]+)\)/g,
      '((__r) => { const __st = _hal_spiReceive($1, __r, $3, $4); $2 = __r.value; return __st; })({ value: $2 })']);

    // Ethernet HAL
    rules.push([/\bHAL_ETH_Init\s*\(/g, '_hal_ethInit(']);
    rules.push([/\bHAL_ETH_DeInit\s*\(/g, '_hal_ethDeInit(']);
    rules.push([/\bHAL_ETH_Start\s*\(/g, '_hal_ethStart(']);
    rules.push([/\bHAL_ETH_Stop\s*\(/g, '_hal_ethStop(']);
    rules.push([/\bHAL_ETH_ReadPHYRegister\s*\(/g, '_hal_ethReadPHYRegister(']);
    rules.push([/\bHAL_ETH_WritePHYRegister\s*\(/g, '_hal_ethWritePHYRegister(']);
    rules.push([/\bHAL_ETH_GetReceivedFrame\s*\(/g, '_hal_ethGetReceivedFrame(']);
    rules.push([/\bHAL_ETH_TransmitFrame\s*\(/g, '_hal_ethTransmitFrame(']);
    rules.push([/\bHAL_ETH_GetState\s*\(/g, '_hal_ethGetState(']);

    // ADC HAL
    rules.push([/\bHAL_ADC_Init\s*\(/g, '_hal_adcInit(']);
    rules.push([/\bHAL_ADC_ConfigChannel\s*\(/g, '_hal_adcConfigChannel(']);
    rules.push([/\bHAL_ADC_Start\s*\(/g, '_hal_adcStart(']);
    rules.push([/\bHAL_ADC_Stop\s*\(/g, '_hal_adcStop(']);
    rules.push([/\bHAL_ADC_GetValue\s*\(/g, '_hal_adcGetValue(']);
    rules.push([/\bHAL_ADC_PollForConversion\s*\(/g, '_hal_adcPollForConversion(']);

    // DAC HAL
    rules.push([/\bHAL_DAC_Init\s*\(/g, '_hal_dacInit(']);
    rules.push([/\bHAL_DAC_ConfigChannel\s*\(/g, '_hal_dacConfigChannel(']);
    rules.push([/\bHAL_DAC_Start\s*\(/g, '_hal_dacStart(']);
    rules.push([/\bHAL_DAC_Stop\s*\(/g, '_hal_dacStop(']);
    rules.push([/\bHAL_DAC_SetValue\s*\(/g, '_hal_dacSetValue(']);
    rules.push([/\bHAL_DAC_GetValue\s*\(/g, '_hal_dacGetValue(']);

    // UART HAL
    rules.push([/\bHAL_UART_Init\s*\(/g, '_hal_uartInit(']);
    rules.push([/\bHAL_UART_Transmit_IT\s*\(/g, '_hal_uartTransmit(']);
    rules.push([/\bHAL_UART_Receive_IT\s*\(/g, '_hal_uartReceiveIT(']);
    rules.push([/\bHAL_UART_Transmit\s*\(/g, '_hal_uartTransmit(']);
    rules.push([/\bHAL_UART_Receive\s*\(/g, 'await _hal_uartReceive(']);

    // SPI HAL
    rules.push([/\bHAL_SPI_Init\s*\(/g, '_hal_spiInit(']);
    rules.push([/\bHAL_SPI_TransmitReceive\s*\(/g, '_hal_spiTransmitReceive(']);
    rules.push([/\bHAL_SPI_Transmit\s*\(/g, '_hal_spiTransmit(']);
    rules.push([/\bHAL_SPI_Receive\s*\(/g, '_hal_spiReceive(']);

    // I2C HAL
    rules.push([/\bHAL_I2C_Init\s*\(/g, '_hal_i2cInit(']);
    rules.push([/\bHAL_I2C_IsDeviceReady\s*\(/g, '_hal_i2cIsDeviceReady(']);
    rules.push([/\bHAL_I2C_Master_Transmit\s*\(/g, '_hal_i2cMasterTransmit(']);
    rules.push([/\bHAL_I2C_Master_Receive\s*\(/g, '_hal_i2cMasterReceive(']);
    rules.push([/\bHAL_I2C_Mem_Write\s*\(/g, '_hal_i2cMemWrite(']);
    rules.push([/\bHAL_I2C_Mem_Read\s*\(/g, '_hal_i2cMemRead(']);

    // RTC, RNG, IWDG, CRC HAL
    rules.push([/\bHAL_RTC_Init\s*\(/g, '_hal_rtcInit(']);
    rules.push([/\bHAL_RTC_SetTime\s*\(/g, '_hal_rtcSetTime(']);
    rules.push([/\bHAL_RTC_GetTime\s*\(/g, '_hal_rtcGetTime(']);
    rules.push([/\bHAL_RTC_SetDate\s*\(/g, '_hal_rtcSetDate(']);
    rules.push([/\bHAL_RTC_GetDate\s*\(/g, '_hal_rtcGetDate(']);
    rules.push([/\bHAL_RNG_Init\s*\(/g, '_hal_rngInit(']);
    rules.push([/\bHAL_RNG_GenerateRandomNumber\s*\(/g, '_hal_rngGenerate(']);
    rules.push([/\bHAL_IWDG_Init\s*\(/g, '_hal_iwdgInit(']);
    rules.push([/\bHAL_IWDG_Refresh\s*\(/g, '_hal_iwdgRefresh(']);
    rules.push([/\bHAL_CRC_Init\s*\(/g, '_hal_crcInit(']);
    rules.push([/\bHAL_CRC_Calculate\s*\(/g, '_hal_crcCalculate(']);
    rules.push([/\bHAL_CRC_Accumulate\s*\(/g, '_hal_crcAccumulate(']);

    rules.push([/\bError_Handler\s*\(/g, '_errorHandler(']);
    rules.push([/\b__enable_irq\s*\(\)/g, '_noop()']);
    rules.push([/\b__disable_irq\s*\(\)/g, '_noop()']);
    rules.push([/\b__NOP\s*\(\)/g, '_noop()']);
    rules.push([/\b__WFI\s*\(\)/g, '_noop()']);
    rules.push([/\b__WFE\s*\(\)/g, '_noop()']);
    rules.push([/\b__DSB\s*\(\)/g, '_noop()']);
    rules.push([/\b__ISB\s*\(\)/g, '_noop()']);

    // Touchscreen FT5336 & BSP APIs
    rules.push([/\bBSP_TS_Init\s*\(/g, '_bsp_tsInit(']);
    rules.push([/\bBSP_TS_GetState\s*\(/g, '_bsp_tsGetState(']);
    rules.push([/\bBSP_TS_ITConfig\s*\(/g, '_noop(']);
    rules.push([/\bBSP_TS_ITGetStatus\s*\(/g, '_noop(']);
    rules.push([/\bBSP_TS_ITClear\s*\(/g, '_noop(']);

    // On-board User Button B1 BSP APIs
    rules.push([/\bBSP_PB_Init\s*\(/g, '_bsp_pbInit(']);
    rules.push([/\bBSP_PB_GetState\s*\(/g, '_bsp_pbGetState(']);

    // MicroSD FATFS & BSP SD APIs
    rules.push([/\bBSP_SD_Init\s*\(/g, '_bsp_sdInit(']);
    rules.push([/\bBSP_SD_GetCardState\s*\(/g, '_bsp_sdGetCardState(']);
    rules.push([/\bf_mount\s*\(/g, '_f_mount(']);
    rules.push([/\bf_open\s*\(/g, '_f_open(']);
    rules.push([/\bf_write\s*\(/g, '_f_write(']);
    rules.push([/\bf_read\s*\(/g, '_f_read(']);
    rules.push([/\bf_close\s*\(/g, '_f_close(']);
    rules.push([/\bf_puts\s*\(/g, '_f_puts(']);
    rules.push([/\bf_gets\s*\(/g, '_f_gets(']);

    // Hardware Timers & PWM
    rules.push([/\bHAL_TIM_Base_Init\s*\(/g, '_hal_timBaseInit(']);
    rules.push([/\bHAL_TIM_Base_Start\s*\(/g, '_hal_timBaseStart(']);
    rules.push([/\bHAL_TIM_Base_Start_IT\s*\(/g, '_hal_timBaseStartIT(']);
    rules.push([/\bHAL_TIM_Base_Stop\s*\(/g, '_hal_timBaseStop(']);
    rules.push([/\bHAL_TIM_Base_Stop_IT\s*\(/g, '_hal_timBaseStopIT(']);
    rules.push([/\bHAL_TIM_PWM_Init\s*\(/g, '_hal_timPwmInit(']);
    rules.push([/\bHAL_TIM_PWM_ConfigChannel\s*\(/g, '_hal_timPwmConfigChannel(']);
    rules.push([/\bHAL_TIM_PWM_Start\s*\(/g, '_hal_timPwmStart(']);
    rules.push([/\bHAL_TIM_PWM_Stop\s*\(/g, '_hal_timPwmStop(']);
    rules.push([/\b__HAL_TIM_SET_COMPARE\s*\(/g, '_hal_timSetCompare(']);
    rules.push([/\b__HAL_TIM_GET_COMPARE\s*\(/g, '_hal_timGetCompare(']);
    rules.push([/\b__HAL_TIM_SET_AUTORELOAD\s*\(/g, '_hal_timSetAutoreload(']);
    rules.push([/\b__HAL_TIM_GET_COUNTER\s*\(/g, '_hal_timGetCounter(']);

    rules.push([/\bHAL_GetTick\s*\(/g, '_hal_getTick(']);
    rules.push([/\bHAL_IncTick\s*\(\)/g, '_hal_incTick()']);

    // Register compound assignments & simple assignments (supports division `/` and avoids matching `==`)
    var rhsExpr = '((?:(?!(?:\\/\\/|\\/\\*))[^;])+)';
    rules.push([new RegExp(periphFieldPat + '\\s*\\|=\\s*' + rhsExpr, 'g'),
      function (m, p, f, v) { return '_regW(' + _pfx(p, f) + ', _regR(' + _pfx(p, f) + ') | (' + v.trim() + '))'; }]);
    rules.push([new RegExp(periphFieldPat + '\\s*&=\\s*~\\s*\\(([^)]+)\\)', 'g'),
      function (m, p, f, v) { return '_regW(' + _pfx(p, f) + ', _regR(' + _pfx(p, f) + ') & ~(' + v + '))'; }]);
    rules.push([new RegExp(periphFieldPat + '\\s*&=\\s*~\\s*(\\S+)', 'g'),
      function (m, p, f, v) { return '_regW(' + _pfx(p, f) + ', _regR(' + _pfx(p, f) + ') & ~(' + v + '))'; }]);
    rules.push([new RegExp(periphFieldPat + '\\s*&=\\s*' + rhsExpr, 'g'),
      function (m, p, f, v) { return '_regW(' + _pfx(p, f) + ', _regR(' + _pfx(p, f) + ') & (' + v.trim() + '))'; }]);
    rules.push([new RegExp(periphFieldPat + '\\s*\\^=\\s*' + rhsExpr, 'g'),
      function (m, p, f, v) { return '_regW(' + _pfx(p, f) + ', _regR(' + _pfx(p, f) + ') ^ (' + v.trim() + '))'; }]);
    rules.push([new RegExp(periphFieldPat + '\\s*<<=\\s*' + rhsExpr, 'g'),
      function (m, p, f, v) { return '_regW(' + _pfx(p, f) + ', _regR(' + _pfx(p, f) + ') << (' + v.trim() + '))'; }]);
    rules.push([new RegExp(periphFieldPat + '\\s*>>=\\s*' + rhsExpr, 'g'),
      function (m, p, f, v) { return '_regW(' + _pfx(p, f) + ', _regR(' + _pfx(p, f) + ') >> (' + v.trim() + '))'; }]);

    // Simple assignment: negative lookahead skips `==`
    rules.push([new RegExp(periphFieldPat + '\\s*=(?!=)\\s*' + rhsExpr, 'g'),
      function (m, p, f, v) { return '_regW(' + _pfx(p, f) + ', (' + v.trim() + '))'; }]);

    // Register reads (rvalue)
    rules.push([new RegExp('(?<!_reg[WR]\\()' + periphFieldPat, 'g'),
      function (m, p, f) { return '_regR(' + _pfx(p, f) + ')'; }]);

    // Busy-wait yield injection — runs AFTER periph-field -> _regR conversion
    rules.push([/while\s*\(\s*!\s*\(\s*_regR\s*\(\s*(0x40011000|0x40004400|0x40004800|0x40004C00|0x40005000|0x40011400|0x4001101c|0x4000441c|0x4000481c|0x40004c1c|0x4000501c|0x4001141c)\s*\)\s*&\s*(0x[0-9A-Fa-f]+|USART_(?:SR|ISR)_\w+|ADC_SR_\w+)\s*\)\s*\)\s*;/g,
      function (m, addr, mask) {
        return 'while (!(_regR(' + addr + ') & ' + mask + ')) { await new Promise(r => setTimeout(r, 0)); }';
      }]);

    rules.push([/while\s*\(\s*!\s*\(\s*_regR\s*\(\s*(0x40012000|0x40012400|0x40012800)\s*\)\s*&\s*(0x[0-9A-Fa-f]+|ADC_SR_\w+)\s*\)\s*\)\s*;/g,
      function (m, addr, mask) {
        return 'while (!(_regR(' + addr + ') & ' + mask + ')) { await new Promise(r => setTimeout(r, 0)); }';
      }]);

    rules.push([/while\s*\(\s*!\s*\(\s*_regR\s*\(\s*(0x40013008|0x40003808|0x40003c08|0x40013408)\s*\)\s*&\s*(0x[0-9A-Fa-f]+|SPI_SR_\w+)\s*\)\s*\)\s*;/g,
      function (m, addr, mask) {
        return 'while (!(_regR(' + addr + ') & ' + mask + ')) { await new Promise(r => setTimeout(r, 0)); }';
      }]);

    rules.push([/while\s*\(\s*!\s*\(\s*_regR\s*\(\s*(0x40005414|0x40005814|0x40005c14)\s*\)\s*&\s*(0x[0-9A-Fa-f]+|I2C_SR\w*)\s*\)\s*\)\s*;/g,
      function (m, addr, mask) {
        return 'while (!(_regR(' + addr + ') & ' + mask + ')) { await new Promise(r => setTimeout(r, 0)); }';
      }]);

    rules.push([/while\s*\(\s*!\s*\(\s*_regR\s*\(\s*(0x[0-9A-Fa-f]+)\s*\)\s*&\s*([^)]+)\)\s*\)\s*;/g,
      function (m, addr, mask) {
        return 'while (!(_regR(' + addr + ') & ' + mask + ')) { await new Promise(r => setTimeout(r, 0)); }';
      }]);

    rules.push([/\*\s*\(\s*\(\s*volatile\s+(?:unsigned\s+)?(?:long|int|short|char)\s*\*\s*\)\s*(0x[0-9A-Fa-f]+)\s*\)\s*=(?!=)\s*([^;]+)/g,
      '_regW($1, ($2))']);
    rules.push([/\*\s*\(\s*\(\s*volatile\s+(?:unsigned\s+)?(?:long|int|short|char)\s*\*\s*\)\s*(0x[0-9A-Fa-f]+)\s*\)/g,
      '_regR($1)']);

    return rules;
  })(),

  runtime: function (self) {
    var regs = {};

    var GPIO_BASES = {
      A: 0x40020000, B: 0x40020400, C: 0x40020800,
      D: 0x40020C00, E: 0x40021000, F: 0x40021400,
      G: 0x40021800, H: 0x40021C00, I: 0x40022000,
      J: 0x40022400, K: 0x40022800,
    };

    var GPIO_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K'];

    // Arduino-header + Disco onboard pin mappings (unique pin keys, no collisions)
    var PORT_PIN_MAP = {
      'I_1': 'pin_13',     // LD1 / D13
      'I_11': 'pin_PI11',  // B1 User Button
      'C_7': 'pin_0',      // D0 / RX
      'C_6': 'pin_1',      // D1 / TX
      'G_6': 'pin_2',      // D2
      'D_12': 'pin_3',     // D3 / TIM4_CH1
      'D_13': 'pin_4',     // D4 / TIM4_CH2
      'D_14': 'pin_5',     // D5 / TIM4_CH3
      'D_15': 'pin_6',     // D6 / TIM4_CH4
      'G_11': 'pin_7',     // D7
      'G_12': 'pin_8',     // D8
      'B_8': 'pin_9',      // D9 / TIM10_CH1 / I2C1_SCL (D15)
      'B_10': 'pin_10',    // D10 / TIM2_CH3
      'E_5': 'pin_11',     // D11 / TIM9_CH1
      'E_6': 'pin_12',     // D12 / TIM9_CH2
      'B_9': 'pin_PB9',    // D14 / I2C1_SDA
      'B_6': 'pin_PB6',    // Bottom header PB6
      'B_7': 'pin_PB7',    // Bottom header PB7
      'A_9': 'pin_PA9',    // Bottom header PA9
      'A_10': 'pin_PA10',  // Bottom header PA10
      'A_0': 'pin_14',     // A0 (ADC1_IN0)
      'A_4': 'pin_15',     // A1 (ADC1_IN4 / DAC_OUT1)
      'A_5': 'pin_16',     // A2 (ADC1_IN5 / DAC_OUT2)
      'A_6': 'pin_17',     // A3 (ADC1_IN6)
      'A_7': 'pin_18',     // A4 (ADC1_IN7)
      'C_4': 'pin_19',     // A5 (ADC1_IN14)
    };

    var PIN_TO_PORT_BIT = {};
    Object.keys(PORT_PIN_MAP).forEach(function (k) {
      var parts = k.split('_');
      PIN_TO_PORT_BIT[PORT_PIN_MAP[k]] = { letter: parts[0], bit: parseInt(parts[1], 10) };
    });

    var ADC_CR2_ADON = (1 << 0);
    var ADC_CR2_SWSTART = (1 << 30);
    var ADC_SR_EOC = (1 << 1);

    Object.keys(GPIO_BASES).forEach(function (letter) {
      var base = GPIO_BASES[letter];
      for (var off = 0x00; off <= 0x24; off += 4) regs[base + off] = 0;
    });

    regs[0x40023830] = 0; // RCC_AHB1ENR
    regs[0x40023834] = 0; // RCC_AHB2ENR
    regs[0x40023840] = 0; // RCC_APB1ENR
    regs[0x40023844] = 0; // RCC_APB2ENR
    regs[0x40013C00] = 0; // EXTI_IMR
    regs[0x40013C08] = 0; // EXTI_RTSR
    regs[0x40013C0C] = 0; // EXTI_FTSR
    regs[0x40013C14] = 0; // EXTI_PR
    regs[0x40023000] = 0xFFFFFFFF; // CRC_DR
    regs[0x40023010] = 0xFFFFFFFF; // CRC_INIT
    regs[0x40003004] = 0; // IWDG_PR
    regs[0x40003008] = 0x0FFF; // IWDG_RLR

    // Default RTC time: 12:00:00, 2026-01-01
    var rtcState = {
      hours: 12, minutes: 0, seconds: 0,
      year: 26, month: 1, date: 1, weekDay: 4,
      lastSyncMs: self.simTime || 0,
    };

    var iwdgState = {
      enabled: false,
      timeoutMs: 1000,
      lastRefreshMs: self.simTime || 0,
    };

    var adcResolution = {
      0x40012000: 12,
      0x40012400: 12,
      0x40012800: 12,
    };

    var UART_BASES = {
      0x40011000: 'USART1', 0x40004400: 'USART2', 0x40004800: 'USART3',
      0x40004C00: 'UART4', 0x40005000: 'UART5', 0x40011400: 'USART6',
    };

    var UART_RX_FIFOS = {};
    Object.keys(UART_BASES).forEach(function (addr) {
      UART_RX_FIFOS[addr] = [];
    });

    var uartItPending = null;
    var nvicEnabled = {};
    var prevPinLevelForExti = {};

    // SPI & I2C state
    var spiRxBytes = { 0x40013000: 0, 0x40003800: 0, 0x40003C00: 0, 0x40013400: 0 };
    var i2cRegMem = {};
    var i2cState = { addr: 0, regPtr: 0, rxQueue: [], txBuf: [], started: false };

    self._stm32_tick = 0;

    function _getStm32Board() {
      var canvas = window.CircuitCanvas;
      if (!canvas || !Array.isArray(canvas.components)) return null;
      return canvas.components.find(function (c) { return c.type === 'stm32f746_disco'; }) || null;
    }

    function _getCallback(name) {
      if (self._stm32Callbacks && typeof self._stm32Callbacks[name] === 'function') {
        return self._stm32Callbacks[name];
      }
      if (typeof window[name] === 'function') return window[name];
      if (self._compiledCtx && typeof self._compiledCtx[name] === 'function') return self._compiledCtx[name];
      return null;
    }

    function _invokeCallback(name, arg) {
      var fn = _getCallback(name);
      if (!fn) return false;
      try {
        var res = arg !== undefined ? fn(arg) : fn();
        if (res && typeof res.catch === 'function') res.catch(function () {});
        return true;
      } catch (_e) {
        return false;
      }
    }

    function _getPortLetter(addr) {
      var base = addr & 0xFFFFFC00;
      for (var i = 0; i < GPIO_LETTERS.length; i++) {
        var letter = GPIO_LETTERS[i];
        if (GPIO_BASES[letter] === base) return letter;
      }
      return null;
    }

    function _getOffset(addr) {
      return addr & 0xFF;
    }

    function _pinKeysFor(portLetter, bit) {
      var keys = ['pin_P' + portLetter + '_' + bit];
      var mapped = PORT_PIN_MAP[portLetter + '_' + bit];
      if (mapped) keys.unshift(mapped);
      return keys;
    }

    function _syncInputFromSimulator(portLetter, bit) {
      var key = portLetter + '_' + bit;
      var pinName = PORT_PIN_MAP[key];

      // On-board User Button B1 (PI11)
      if (portLetter === 'I' && bit === 11) {
        var board = _getStm32Board();
        if (board && board.runtimeState && board.runtimeState._userBtnPressed) return 1;
        if ((self.pinStates && (self.pinStates['pin_USER_BTN'] > 0 || self.pinStates['pin_PI11'] > 0)) ||
            (window.ArduinoSim && window.ArduinoSim.pinStates && (window.ArduinoSim.pinStates['pin_USER_BTN'] > 0 || window.ArduinoSim.pinStates['pin_PI11'] > 0))) {
          return 1;
        }
      }

      // If configured as output in MODER, reflect ODR bit just like real STM32 IDR
      var base = GPIO_BASES[portLetter];
      if (base !== undefined) {
        var moder = regs[base + 0x00] || 0;
        if (((moder >> (bit * 2)) & 0x03) === 0x01) {
          return ((regs[base + 0x14] || 0) >> bit) & 1;
        }
      }

      var fallbackKey = 'pin_P' + portLetter + '_' + bit;
      var pinState = pinName ? self.pinStates[pinName] : self.pinStates[fallbackKey];
      if ((!pinState || pinState <= 0) && self.pinStates[fallbackKey] > 0) {
        pinState = self.pinStates[fallbackKey];
      }
      if ((!pinState || pinState <= 0) && window.ArduinoSim && window.ArduinoSim.pinStates) {
        var simState = (pinName ? window.ArduinoSim.pinStates[pinName] : 0) || window.ArduinoSim.pinStates[fallbackKey];
        if (simState && simState > 0) pinState = simState;
      }
      return (pinState && pinState > 0) ? 1 : 0;
    }

    function _uartHandler(baseAddr, byte) {
      if (self._serialLog) self._serialLog(String.fromCharCode(byte));
    }

    function _uartHasRx(baseAddr) {
      var fifo = UART_RX_FIFOS[baseAddr];
      if (fifo && fifo.length > 0) return true;
      if (baseAddr === 0x40011000 && self.serialInputBuffer && self.serialInputBuffer.length > 0) return true;
      return false;
    }

    function _uartPopRx(baseAddr) {
      var fifo = UART_RX_FIFOS[baseAddr];
      if (fifo && fifo.length > 0) {
        var b = fifo.shift();
        if (baseAddr === 0x40011000 && self.serialInputBuffer && self.serialInputBuffer.length > 0) {
          self.serialInputBuffer.shift();
        }
        return b;
      }
      if (baseAddr === 0x40011000 && self.serialInputBuffer && self.serialInputBuffer.length > 0) {
        return self.serialInputBuffer.shift().charCodeAt(0) & 0xFF;
      }
      return 0;
    }

    function _resolveUartBase(uartHandle) {
      if (typeof uartHandle === 'object' && uartHandle !== null && uartHandle.Instance !== undefined) {
        var inst = uartHandle.Instance;
        if (inst === 'USART1' || inst === 0x40011000) return 0x40011000;
        if (inst === 'USART2' || inst === 0x40004400) return 0x40004400;
        if (inst === 'USART3' || inst === 0x40004800) return 0x40004800;
        if (inst === 'UART4'  || inst === 0x40004C00) return 0x40004C00;
        if (inst === 'UART5'  || inst === 0x40005000) return 0x40005000;
        if (inst === 'USART6' || inst === 0x40011400) return 0x40011400;
      }
      return 0x40011000;
    }

    // Hook serial input from simulator.js
    self._stm32_onSerialInput = function (text) {
      if (typeof text !== 'string' || !text.length) return;
      var fifo = UART_RX_FIFOS[0x40011000];
      for (var i = 0; i < text.length; i++) {
        fifo.push(text.charCodeAt(i) & 0xFF);
      }
      if (fifo.length > 4096) fifo.splice(0, fifo.length - 4096);

      // Dispatch UART RX interrupt / HAL_UART_Receive_IT callback if armed
      if (uartItPending && fifo.length >= (uartItPending.size || 1)) {
        var req = uartItPending;
        uartItPending = null;
        var arr = [];
        for (var j = 0; j < (req.size || 1); j++) {
          arr.push(_uartPopRx(req.baseAddr));
        }
        if (Array.isArray(req.pData)) {
          for (var k = 0; k < arr.length; k++) req.pData[k] = arr[k];
        } else if (typeof req.pData === 'object' && req.pData !== null) {
          req.pData.value = arr.length === 1 ? arr[0] : String.fromCharCode.apply(null, arr);
        }
        _invokeCallback('HAL_UART_RxCpltCallback', req.huart);
      } else if ((regs[0x4001100C] || 0) & (1 << 5)) { // USART1 CR1_RXNEIE
        _invokeCallback('USART1_IRQHandler');
      }
    };

    // EXTI Pin-change hook from simulator.js (deduplicated per EXTI line bit)
    self._stm32_onPinChange = function (key, val) {
      var bit = -1;
      if (key === 'pin_PI11' || key === 'pin_USER_BTN') {
        bit = 11;
      } else if (PIN_TO_PORT_BIT[key]) {
        bit = PIN_TO_PORT_BIT[key].bit;
      } else {
        var pm = /^pin_P[A-K]_(\d+)$/.exec(key);
        if (pm) bit = parseInt(pm[1], 10);
      }
      if (bit < 0 || bit > 15) return;

      var nextLvl = (Number(val) || 0) > 0 ? 1 : 0;
      var lineKey = 'line_' + bit;
      var prevLvl = prevPinLevelForExti[lineKey] !== undefined ? prevPinLevelForExti[lineKey] : 0;
      prevPinLevelForExti[lineKey] = nextLvl;
      if (prevLvl === nextLvl) return;

      var imr = regs[0x40013C00] || 0;
      var rtsr = regs[0x40013C08] || 0;
      var ftsr = regs[0x40013C0C] || 0;
      var mask = 1 << bit;
      if (!(imr & mask)) return;

      var rising = prevLvl === 0 && nextLvl === 1;
      var falling = prevLvl === 1 && nextLvl === 0;
      if ((rising && (rtsr & mask)) || (falling && (ftsr & mask))) {
        regs[0x40013C14] = (regs[0x40013C14] || 0) | mask; // EXTI_PR
        var extiIrqName = bit <= 4 ? ('EXTI' + bit + '_IRQHandler') : (bit <= 9 ? 'EXTI9_5_IRQHandler' : 'EXTI15_10_IRQHandler');
        if (!_invokeCallback(extiIrqName)) {
          _invokeCallback('HAL_GPIO_EXTI_Callback', mask);
          regs[0x40013C14] &= ~mask;
        }
      }
    };

    // ── Helper: Read 12-bit (or configured resolution) ADC channel ──
    function _readAdcChannelValue(adcBase, channel) {
      var resBits = adcResolution[adcBase] || 12;
      var maxVal = (1 << resBits) - 1;
      var adcVal = 0;

      if (channel === 18) {
        // Internal temperature sensor (~25°C -> 0.76V -> ~943 @ 12-bit)
        return Math.round((0.76 / 3.3) * maxVal);
      }
      if (channel === 17) {
        // Internal VREFINT (~1.21V -> ~1501 @ 12-bit)
        return Math.round((1.21 / 3.3) * maxVal);
      }

      var gpioLetter = null;
      var gpioBit = -1;
      if (channel <= 7) { gpioLetter = 'A'; gpioBit = channel; }
      else if (channel <= 9) { gpioLetter = 'B'; gpioBit = channel - 8; }
      else if (channel <= 15) { gpioLetter = 'C'; gpioBit = channel - 10; }

      if (gpioLetter) {
        var adcKey = gpioLetter + '_' + gpioBit;
        var pinName = PORT_PIN_MAP[adcKey];
        if (pinName) {
          var pinNum = parseInt(pinName.replace('pin_', ''), 10);
          var stmMap = { 14: 'A0', 15: 'A1', 16: 'A2', 17: 'A3', 18: 'A4', 19: 'A5' };
          var adcLabel = stmMap[pinNum] || null;
          var gotCanvas = false;
          if (adcLabel) {
            var canvas = window.CircuitCanvas;
            if (canvas && typeof canvas._readAnalogInput === 'function') {
              var board = typeof canvas.getBoardInst === 'function' ? canvas.getBoardInst() : _getStm32Board();
              if (board) {
                var measured = Number(canvas._readAnalogInput(board.id, adcLabel));
                if (Number.isFinite(measured)) {
                  adcVal = Math.round((measured / 1023) * maxVal);
                  gotCanvas = true;
                }
              }
            }
          }
          if (!gotCanvas && self.pinStates[pinName] !== undefined) {
            var raw = Number(self.pinStates[pinName]) || 0;
            adcVal = raw <= 1 ? Math.round(raw * maxVal) : (raw <= 3.3 ? Math.round((raw / 3.3) * maxVal) : Math.round((raw / 1023) * maxVal));
          }
        }
      }
      if (adcVal < 0) adcVal = 0;
      if (adcVal > maxVal) adcVal = maxVal;
      return adcVal;
    }

    // ── Helper: DAC output -> pin_15 (PA4/A1) & pin_16 (PA5/A2) + DSO history ──
    function _updateDacOutput(chIdx, raw12) {
      var code12 = Math.max(0, Math.min(4095, raw12 & 0xFFF));
      var vOut = (code12 / 4095) * 3.3;
      var pwm8 = Math.round((code12 / 4095) * 255);
      var pinKey = chIdx === 1 ? 'pin_15' : 'pin_16'; // A1=PA4=DAC1, A2=PA5=DAC2
      regs[0x40007400 + (chIdx === 1 ? 0x2C : 0x30)] = code12; // DOR1 / DOR2

      self.pinModes[pinKey] = 'DAC';
      if (!self._dacVoltages) self._dacVoltages = {};
      self._dacVoltages[pinKey] = vOut;
      self.pinStates[pinKey] = pwm8;
      self._emitPinChange(pinKey, pwm8);

      var boardInst = _getStm32Board();
      if (boardInst && typeof self.simTime === 'number' && Number.isFinite(self.simTime)) {
        var tSec = self.simTime / 1000;
        if (!boardInst._dacHistory) boardInst._dacHistory = [];
        var hist = boardInst._dacHistory;
        var last = hist.length > 0 ? hist[hist.length - 1] : null;
        if (last && tSec < last.t) hist.length = 0;
        var prev = hist.length > 0 ? hist[hist.length - 1] : null;
        if (!prev || Math.abs(vOut - prev.v) > 1e-6 || (tSec - prev.t) >= 0.0005) {
          hist.push({ t: tSec, v: vOut });
          if (hist.length > 4096) hist.splice(0, hist.length - 4096);
        }
      }
    }

    // ── Helper: Advance RTC from simTime ──
    function _syncRtcFromSimTime() {
      var now = self.simTime || 0;
      var deltaMs = Math.max(0, now - rtcState.lastSyncMs);
      if (deltaMs < 1000) return;
      var addSec = Math.floor(deltaMs / 1000);
      rtcState.lastSyncMs += addSec * 1000;
      rtcState.seconds += addSec;
      while (rtcState.seconds >= 60) { rtcState.seconds -= 60; rtcState.minutes++; }
      while (rtcState.minutes >= 60) { rtcState.minutes -= 60; rtcState.hours++; }
      while (rtcState.hours >= 24) {
        rtcState.hours -= 24;
        rtcState.date++;
        rtcState.weekDay = (rtcState.weekDay % 7) + 1;
        if (rtcState.date > 28) { rtcState.date = 1; rtcState.month++; }
        if (rtcState.month > 12) { rtcState.month = 1; rtcState.year++; }
      }
    }

    function _toBcd(v) {
      return ((Math.floor(v / 10) & 0x0F) << 4) | (Math.floor(v) % 10);
    }

    function _fromBcd(v) {
      return (((v >> 4) & 0x0F) * 10) + (v & 0x0F);
    }

    function _encodeRtcTr() {
      return (_toBcd(rtcState.hours) << 16) | (_toBcd(rtcState.minutes) << 8) | _toBcd(rtcState.seconds);
    }

    function _encodeRtcDr() {
      return (_toBcd(rtcState.year) << 16) | ((rtcState.weekDay & 0x07) << 13) | (_toBcd(rtcState.month) << 8) | _toBcd(rtcState.date);
    }

    // ── Helper: Check IWDG timeout ──
    function _checkIwdg() {
      if (!iwdgState.enabled) return;
      var elapsed = (self.simTime || 0) - iwdgState.lastRefreshMs;
      if (elapsed >= iwdgState.timeoutMs) {
        iwdgState.enabled = false;
        if (self._serialLog) self._serialLog('[STM32 IWDG] Watchdog timeout reset!\n', 'system');
        self._restartPending = true;
      }
    }

    // ── Helper: PWM duty update on Timer CCR write ──
    var TIM_PWM_PIN_MAP = {
      0x40000800: ['D_12', 'D_13', 'D_14', 'D_15'], // TIM4 CH1-4 -> D3, D4, D5, D6
      0x40000000: [null, null, 'B_10', null],        // TIM2 CH3 -> D10 (PB10)
      0x40014400: ['B_8', null, null, null],         // TIM10 CH1 -> D9 (PB8)
      0x40014000: ['E_5', 'E_6', null, null],        // TIM9 CH1-2 -> D11 (PE5), D12 (PE6)
    };

    function _applyTimerPwm(timBase, chIdx, ccrVal) {
      var map = TIM_PWM_PIN_MAP[timBase];
      if (!map || !map[chIdx]) return;
      var pinName = PORT_PIN_MAP[map[chIdx]];
      if (!pinName) return;
      var arr = regs[timBase + 0x2C] || 0;
      var duty = 0;
      if (arr > 0) {
        duty = Math.max(0, Math.min(255, Math.round((ccrVal * 255) / arr)));
      } else if (ccrVal > 0) {
        duty = 255;
      }
      self.pinModes[pinName] = 'PWM';
      if (self.pinStates[pinName] !== duty) {
        self.pinStates[pinName] = duty;
        self._emitPinChange(pinName, duty);
      }
    }

    function _readReg(addr) {
      addr = addr >>> 0;
      if (regs[addr] === undefined) regs[addr] = 0;

      var portLetter = _getPortLetter(addr);
      var offset = _getOffset(addr);

      if (portLetter && offset === 0x10) {
        var val = regs[addr] & 0xFFFF0000;
        for (var bit = 0; bit < 16; bit++) {
          if (_syncInputFromSimulator(portLetter, bit)) {
            val |= (1 << bit);
          }
        }
        regs[addr] = val;
        return val >>> 0;
      }

      // USARTx->SR (0x00) or USARTx->ISR (0x1C)
      var uartBases = [0x40011000, 0x40004400, 0x40004800, 0x40004C00, 0x40005000, 0x40011400];
      for (var ui = 0; ui < uartBases.length; ui++) {
        var uBase = uartBases[ui];
        if (addr === uBase || addr === (uBase + 0x1C)) {
          var rxFlag = _uartHasRx(uBase) ? 0x20 : 0; // USART_SR_RXNE
          return ((regs[uBase] || 0) | 0x00C0 | rxFlag) >>> 0;
        }
        if (addr === (uBase + 0x04) || addr === (uBase + 0x24)) { // DR or RDR
          return _uartPopRx(uBase);
        }
      }

      // ADCx->DR (0x4C)
      var adcDrAddrs = [0x4001204C, 0x4001244C, 0x4001284C];
      for (var a = 0; a < adcDrAddrs.length; a++) {
        if (addr === adcDrAddrs[a]) {
          var adcBase = adcDrAddrs[a] - 0x4C;
          var cr2 = regs[adcBase + 0x08] || 0;
          if (cr2 & ADC_CR2_ADON) {
            var sq3 = regs[adcBase + 0x34] || 0;
            var adcVal = _readAdcChannelValue(adcBase, sq3 & 0x1F);
            regs[addr] = adcVal;
            regs[adcBase + 0x00] = (regs[adcBase + 0x00] || 0) | ADC_SR_EOC;
          }
          return regs[addr] || 0;
        }
      }

      // SPIx->SR (0x08) / SPIx->DR (0x0C)
      var spiBases = [0x40013000, 0x40003800, 0x40003C00, 0x40013400];
      for (var si = 0; si < spiBases.length; si++) {
        var sb = spiBases[si];
        if (addr === sb + 0x08) return (regs[addr] || 0) | 0x03; // TXE | RXNE
        if (addr === sb + 0x0C) return spiRxBytes[sb] || 0;
      }

      // I2Cx->SR1 (0x14) / SR2 (0x18) / DR (0x10)
      var i2cBases = [0x40005400, 0x40005800, 0x40005C00];
      for (var ii = 0; ii < i2cBases.length; ii++) {
        var ib = i2cBases[ii];
        if (addr === ib + 0x14) return (regs[addr] || 0) | 0xC7; // TXE | RXNE | BTF | ADDR | SB
        if (addr === ib + 0x18) return (regs[addr] || 0) & ~0x02; // not busy
        if (addr === ib + 0x10) {
          return (i2cState.rxQueue && i2cState.rxQueue.length > 0) ? i2cState.rxQueue.shift() : (regs[addr] || 0);
        }
      }

      // TIMx->CNT (0x24) dynamic calculation when running
      var timBase = addr & 0xFFFFFF00;
      if ((addr & 0xFF) === 0x24 && (regs[timBase + 0x00] & 0x01)) {
        var psc = regs[timBase + 0x28] || 0;
        var arr = regs[timBase + 0x2C] || 0xFFFF;
        var ticks = Math.floor(((self.simTime || 0) * 108000) / (psc + 1));
        return arr > 0 ? (ticks % (arr + 1)) : ticks;
      }

      // RTC->TR / RTC->DR / RTC->ISR
      if (addr === 0x40002800) { _syncRtcFromSimTime(); return _encodeRtcTr() >>> 0; }
      if (addr === 0x40002804) { _syncRtcFromSimTime(); return _encodeRtcDr() >>> 0; }
      if (addr === 0x4000280C) return (regs[addr] || 0) | 0x57; // INITS | RSF | INITF | WUTWF

      // RNG->SR / RNG->DR
      if (addr === 0x50060804) return 0x01; // DRDY
      if (addr === 0x50060808) {
        var rVal = ((Math.random() * 0x100000000) >>> 0);
        regs[addr] = rVal;
        return rVal;
      }

      // SysTick CVR (0xE000E018)
      if (addr === 0xE000E018) {
        var load = regs[0xE000E014] || 215999;
        return load > 0 ? (load - (((self.simTime || 0) * 216000) % (load + 1))) >>> 0 : 0;
      }

      // ETH_DMASR (0x40029014): reports Ethernet link and running state
      if (addr === 0x40029014) {
        var board = _getStm32Board();
        var isConnected = board && board.props ? (board.props.cableConnected !== false && board.props.cableConnected !== 0) : true;
        return isConnected ? (regs[addr] || 0x00010000) : 0;
      }

      return regs[addr] >>> 0;
    }

    function _writeReg(addr, val) {
      addr = addr >>> 0;
      val = val >>> 0;
      var prevVal = regs[addr] || 0;
      regs[addr] = val;

      var portLetter = _getPortLetter(addr);
      var offset = _getOffset(addr);

      // ADC CR2: SWSTART with ADON set -> mark conversion complete (EOC on SR)
      var _adcBases = [0x40012000, 0x40012400, 0x40012800];
      for (var ai = 0; ai < _adcBases.length; ai++) {
        if (addr === (_adcBases[ai] + 0x08)) {
          if ((val & ADC_CR2_ADON) && (val & ADC_CR2_SWSTART)) {
            var srAddr = _adcBases[ai];
            regs[srAddr] = (regs[srAddr] || 0) | ADC_SR_EOC;
            regs[addr] = val & ~ADC_CR2_SWSTART;
          }
          break;
        }
      }

      // GPIO ODR (only drive pins configured as OUTPUT, or bits that actually changed in ODR when MODER wasn't set as input)
      if (portLetter && offset === 0x14) {
        var odrModer = regs[GPIO_BASES[portLetter] + 0x00] || 0;
        var changedBits = prevVal ^ val;
        for (var bit = 0; bit < 16; bit++) {
          var pinModeBits = (odrModer >> (bit * 2)) & 0x03;
          if (pinModeBits === 0x00 && !(changedBits & (1 << bit))) continue;
          if (pinModeBits === 0x00 && (regs[0x40013C00] & (1 << bit))) continue;
          var nv = (val & (1 << bit)) ? 1 : 0;
          var keys = _pinKeysFor(portLetter, bit);
          for (var ki = 0; ki < keys.length; ki++) {
            var pk = keys[ki];
            if (self.pinStates[pk] !== nv) {
              self.pinStates[pk] = nv;
              self._emitPinChange(pk, nv);
            }
          }
        }
      }

      // GPIO BSRR
      if (portLetter && offset === 0x18) {
        var odrAddr = GPIO_BASES[portLetter] + 0x14;
        var odrVal = regs[odrAddr] || 0;
        var setMask = val & 0x0000FFFF;
        var resetMask = (val >> 16) & 0x0000FFFF;
        odrVal = (odrVal | setMask) & ~resetMask;
        regs[odrAddr] = odrVal >>> 0;

        for (var bit2 = 0; bit2 < 16; bit2++) {
          var keys2 = _pinKeysFor(portLetter, bit2);
          if (setMask & (1 << bit2)) {
            for (var k2 = 0; k2 < keys2.length; k2++) {
              self.pinStates[keys2[k2]] = 1;
              self._emitPinChange(keys2[k2], 1);
            }
          }
          if (resetMask & (1 << bit2)) {
            for (var k3 = 0; k3 < keys2.length; k3++) {
              self.pinStates[keys2[k3]] = 0;
              self._emitPinChange(keys2[k3], 0);
            }
          }
        }
      }

      // GPIO MODER
      if (portLetter && offset === 0x00) {
        for (var bit3 = 0; bit3 < 16; bit3++) {
          var keys3 = _pinKeysFor(portLetter, bit3);
          var mode = (val >> (bit3 * 2)) & 0x03;
          var modeStr = mode === 0x01 ? 'OUTPUT' : (mode === 0x00 ? 'INPUT' : 'ALT' + mode);
          for (var k4 = 0; k4 < keys3.length; k4++) {
            self.pinModes[keys3[k4]] = modeStr;
          }
        }
      }

      // EXTI PR: write-1-to-clear
      if (addr === 0x40013C14) {
        // Already overwritten above; keep standard STM32 W1C semantics if invoked directly
        regs[0x40013C14] = ((regs[0x40013C14] || 0) & ~val) >>> 0;
      }

      // USART DR (0x04) & TDR (0x28)
      var uartDrAddrs = [0x40011004, 0x40004404, 0x40004804, 0x40004C04, 0x40005004, 0x40011404,
        0x40011028, 0x40004428, 0x40004828, 0x40004C28, 0x40005028, 0x40011428];
      for (var u = 0; u < uartDrAddrs.length; u++) {
        if (addr === uartDrAddrs[u]) {
          _uartHandler(uartDrAddrs[u] & 0xFFFFFF00, val & 0xFF);
        }
      }

      // DAC registers (0x40007400)
      if (addr === 0x40007408) _updateDacOutput(1, val & 0xFFF);           // DHR12R1
      else if (addr === 0x4000740C) _updateDacOutput(1, (val >> 4) & 0xFFF); // DHR12L1
      else if (addr === 0x40007410) _updateDacOutput(1, (val & 0xFF) << 4);  // DHR8R1
      else if (addr === 0x40007414) _updateDacOutput(2, val & 0xFFF);        // DHR12R2
      else if (addr === 0x40007418) _updateDacOutput(2, (val >> 4) & 0xFFF); // DHR12L2
      else if (addr === 0x4000741C) _updateDacOutput(2, (val & 0xFF) << 4);  // DHR8R2
      else if (addr === 0x40007420) { // DHR12RD
        _updateDacOutput(1, val & 0xFFF);
        _updateDacOutput(2, (val >> 16) & 0xFFF);
      }

      // SPIx->DR (0x0C)
      var spiDrAddrs = [0x4001300C, 0x4000380C, 0x40003C0C, 0x4001340C];
      for (var si = 0; si < spiDrAddrs.length; si++) {
        if (addr === spiDrAddrs[si]) {
          var sBase = spiDrAddrs[si] - 0x0C;
          spiRxBytes[sBase] = _spiBitBangByte(val & 0xFF);
        }
      }

      // I2Cx->DR (0x10) / CR1 (0x00)
      var i2cBases = [0x40005400, 0x40005800, 0x40005C00];
      for (var ii = 0; ii < i2cBases.length; ii++) {
        var ib = i2cBases[ii];
        if (addr === ib + 0x00) {
          if (val & 0x0100) { i2cState.started = true; i2cState.txBuf = []; } // START
          if (val & 0x0200) { i2cState.started = false; i2cState.txBuf = []; } // STOP
        } else if (addr === ib + 0x10) {
          if (i2cState.started && i2cState.txBuf.length === 0) {
            i2cState.addr = (val >> 1) & 0x7F;
            var isRead = (val & 1) !== 0;
            i2cState.txBuf.push(val & 0xFF);
            if (isRead) {
              i2cState.rxQueue = _i2cFetchDeviceRegs(i2cState.addr, i2cState.regPtr, 14);
            }
          } else {
            if (i2cState.txBuf.length === 1) i2cState.regPtr = val & 0xFF;
            i2cState.txBuf.push(val & 0xFF);
          }
        }
      }

      // Timer CCR1..CCR4 PWM updates (TIM2, TIM4, TIM9, TIM10)
      var timBase = addr & 0xFFFFFF00;
      var tOff = addr & 0xFF;
      if (tOff >= 0x34 && tOff <= 0x40 && TIM_PWM_PIN_MAP[timBase]) {
        var chIdx = Math.floor((tOff - 0x34) / 4);
        _applyTimerPwm(timBase, chIdx, val);
      }

      // Timer control registers CR1 / DIER for TIM2, TIM3, TIM4, TIM5
      var timBases = {
        0x40000000: 'TIM2',
        0x40000400: 'TIM3',
        0x40000800: 'TIM4',
        0x40000C00: 'TIM5',
      };
      if (timBases[timBase]) {
        var tName = timBases[timBase];
        if (tOff === 0x00 || tOff === 0x0C) {
          var cr1Val = (tOff === 0x00) ? val : (regs[timBase + 0x00] || 0);
          var dierVal = (tOff === 0x0C) ? val : (regs[timBase + 0x0C] || 0);
          if ((cr1Val & 0x01) && (dierVal & 0x01)) {
            _hal_timBaseStartIT({ Instance: tName });
          } else if (!(cr1Val & 0x01)) {
            _hal_timBaseStopIT({ Instance: tName });
          }
        }
      }

      // IWDG KR (0x40003000)
      if (addr === 0x40003000) {
        if (val === 0xCCCC) {
          var prCode = regs[0x40003004] || 0;
          var rlr = (regs[0x40003008] || 0x0FFF) & 0x0FFF;
          var prescaler = 4 * (1 << (prCode & 0x07));
          iwdgState.timeoutMs = Math.max(10, Math.round(((rlr + 1) * prescaler * 1000) / 32000));
          iwdgState.lastRefreshMs = self.simTime || 0;
          iwdgState.enabled = true;
        } else if (val === 0xAAAA) {
          iwdgState.lastRefreshMs = self.simTime || 0;
        }
      }

      // CRC DR / CR
      if (addr === 0x40023008 && (val & 0x01)) { // CRC_CR RESET
        regs[0x40023000] = regs[0x40023010] || 0xFFFFFFFF;
      } else if (addr === 0x40023000) {
        regs[0x40023000] = _crc32Step(regs[0x40023000] !== undefined ? regs[0x40023000] : 0xFFFFFFFF, val);
      }

      // RTC TR / DR manual register writes
      if (addr === 0x40002800) {
        rtcState.hours = _fromBcd((val >> 16) & 0x3F);
        rtcState.minutes = _fromBcd((val >> 8) & 0x7F);
        rtcState.seconds = _fromBcd(val & 0x7F);
        rtcState.lastSyncMs = self.simTime || 0;
      } else if (addr === 0x40002804) {
        rtcState.year = _fromBcd((val >> 16) & 0xFF);
        rtcState.month = _fromBcd((val >> 8) & 0x1F);
        rtcState.date = _fromBcd(val & 0x3F);
        rtcState.lastSyncMs = self.simTime || 0;
      }
    }

    // ── GPIO HAL Functions ──
    function _hal_gpioWrite(portBase, pinMask, state) {
      var odrAddr = portBase + 0x14;
      var current = _readReg(odrAddr);
      if (state === 1 || state === 0x01) {
        _writeReg(odrAddr, current | pinMask);
      } else {
        _writeReg(odrAddr, current & ~pinMask);
      }
    }

    function _hal_gpioRead(portBase, pinMask) {
      var idrAddr = portBase + 0x10;
      var val = _readReg(idrAddr);
      return (val & pinMask) ? 1 : 0;
    }

    function _hal_gpioToggle(portBase, pinMask) {
      var odrAddr = portBase + 0x14;
      var current = _readReg(odrAddr);
      _writeReg(odrAddr, current ^ pinMask);
    }

    function _hal_gpioInit(portBase, gpioInit) {
      var moderAddr = portBase + 0x00;
      var otyperAddr = portBase + 0x04;
      var ospeedrAddr = portBase + 0x08;
      var pupdrAddr = portBase + 0x0C;

      var moder = _readReg(moderAddr);
      var otyper = _readReg(otyperAddr);
      var ospeedr = _readReg(ospeedrAddr);
      var pupdr = _readReg(pupdrAddr);

      var pin = 0, mode = 0, pull = 0, speed = 0, otype = 0;

      if (typeof gpioInit === 'object' && gpioInit !== null) {
        if (gpioInit.Pin !== undefined) pin = gpioInit.Pin;
        if (gpioInit.Mode !== undefined) mode = gpioInit.Mode;
        if (gpioInit.Pull !== undefined) pull = gpioInit.Pull;
        if (gpioInit.Speed !== undefined) speed = gpioInit.Speed;
        if (gpioInit.OType !== undefined) otype = gpioInit.OType;
      }

      var isIt = (mode & 0x10000000) !== 0;
      var isRising = (mode & 0x00100000) !== 0;
      var isFalling = (mode & 0x00200000) !== 0;
      var moderBits = isIt ? 0x00 : (mode & 0x03);
      if ((mode & 0x10) && !isIt) otype = 1;

      for (var bit = 0; bit < 16; bit++) {
        if (pin & (1 << bit)) {
          moder &= ~(0x03 << (bit * 2));
          moder |= (moderBits << (bit * 2));

          if (otype === 0x01) otyper |= (1 << bit);
          else otyper &= ~(1 << bit);

          ospeedr &= ~(0x03 << (bit * 2));
          ospeedr |= ((speed & 0x03) << (bit * 2));

          pupdr &= ~(0x03 << (bit * 2));
          pupdr |= ((pull & 0x03) << (bit * 2));

          if (isIt) {
            regs[0x40013C00] = (regs[0x40013C00] || 0) | (1 << bit); // EXTI_IMR
            if (isRising) regs[0x40013C08] = (regs[0x40013C08] || 0) | (1 << bit);
            if (isFalling) regs[0x40013C0C] = (regs[0x40013C0C] || 0) | (1 << bit);
          }
        }
      }

      _writeReg(moderAddr, moder);
      _writeReg(otyperAddr, otyper);
      _writeReg(ospeedrAddr, ospeedr);
      _writeReg(pupdrAddr, pupdr);
    }

    function _hal_gpioExtiIrqHandler(gpioPin) {
      if (regs[0x40013C14] & gpioPin) {
        regs[0x40013C14] &= ~gpioPin;
        _invokeCallback('HAL_GPIO_EXTI_Callback', gpioPin);
      }
    }

    function _hal_gpioExtiGetIt(gpioPin) {
      return (regs[0x40013C14] || 0) & gpioPin;
    }

    function _hal_gpioExtiClearIt(gpioPin) {
      regs[0x40013C14] = (regs[0x40013C14] || 0) & ~gpioPin;
    }

    function _hal_nvicEnableIrq(irqn) {
      nvicEnabled[irqn] = true;
    }

    function _hal_nvicDisableIrq(irqn) {
      nvicEnabled[irqn] = false;
    }

    function _hal_nvicSystemReset() {
      if (self._serialLog) self._serialLog('[STM32 NVIC] System Reset triggered!\n', 'system');
      self._restartPending = true;
    }

    async function _hal_delay(ms) {
      _checkIwdg();
      if (self._a && self._a.delay) {
        await self._a.delay(ms);
      }
      _checkIwdg();
    }

    function _hal_init() {
      self._stm32_tick = 0;
    }

    function _hal_systemClockConfig() {}
    function _clkEnable() {}

    // ── ADC HAL Functions ──
    function _resolveAdcBase(adcHandle) {
      var adcBase = 0x40012000;
      if (typeof adcHandle === 'object' && adcHandle !== null && adcHandle.Instance !== undefined) {
        var inst = adcHandle.Instance;
        if (inst === 'ADC1' || inst === 0x40012000) adcBase = 0x40012000;
        else if (inst === 'ADC2' || inst === 0x40012400) adcBase = 0x40012400;
        else if (inst === 'ADC3' || inst === 0x40012800) adcBase = 0x40012800;
      }
      return adcBase;
    }

    function _hal_adcInit(adcHandle) {
      var adcBase = _resolveAdcBase(adcHandle);
      if (adcHandle && adcHandle.Init && adcHandle.Init.Resolution) {
        var r = adcHandle.Init.Resolution;
        if (r === 12 || r === 10 || r === 8 || r === 6) adcResolution[adcBase] = r;
      }
      regs[adcBase + 0x08] = (regs[adcBase + 0x08] || 0) | ADC_CR2_ADON;
      if (typeof adcHandle === 'object' && adcHandle !== null) adcHandle.State = 1;
      return 0;
    }

    function _hal_adcConfigChannel(adcHandle, sConfig) {
      var adcBase = _resolveAdcBase(adcHandle);
      if (typeof sConfig === 'object' && sConfig !== null && sConfig.Channel !== undefined) {
        regs[adcBase + 0x34] = (regs[adcBase + 0x34] & ~0x1F) | (sConfig.Channel & 0x1F);
      }
      return 0;
    }

    function _hal_adcStart(adcHandle) {
      var adcBase = _resolveAdcBase(adcHandle);
      regs[adcBase + 0x08] = (regs[adcBase + 0x08] || 0) | ADC_CR2_ADON;
      var sqr3 = _readReg(adcBase + 0x34);
      var channel = sqr3 & 0x1F;
      var adcVal = _readAdcChannelValue(adcBase, channel);
      regs[adcBase + 0x00] = (regs[adcBase + 0x00] || 0) | ADC_SR_EOC;
      regs[adcBase + 0x4C] = adcVal;
      return 0;
    }

    function _hal_adcStop(adcHandle) {
      var adcBase = _resolveAdcBase(adcHandle);
      regs[adcBase + 0x08] = (regs[adcBase + 0x08] || 0) & ~ADC_CR2_ADON;
      return 0;
    }

    function _hal_adcGetValue(adcHandle) {
      var adcBase = _resolveAdcBase(adcHandle);
      return regs[adcBase + 0x4C] || 0;
    }

    function _hal_adcPollForConversion(adcHandle, timeout) {
      return 0; // HAL_OK
    }

    // ── DAC HAL Functions ──
    function _hal_dacInit(hdac) {
      if (typeof hdac === 'object' && hdac !== null) hdac.State = 1;
      return 0;
    }

    function _hal_dacConfigChannel(hdac, sConfig, channel) {
      return 0;
    }

    function _hal_dacStart(hdac, channel) {
      var ch = (channel === 16) ? 2 : 1;
      regs[0x40007400] = (regs[0x40007400] || 0) | (ch === 1 ? 0x01 : 0x10000);
      return 0;
    }

    function _hal_dacStop(hdac, channel) {
      var ch = (channel === 16) ? 2 : 1;
      regs[0x40007400] = (regs[0x40007400] || 0) & ~(ch === 1 ? 0x01 : 0x10000);
      return 0;
    }

    function _hal_dacSetValue(hdac, channel, alignment, data) {
      var ch = (channel === 16) ? 2 : 1;
      var raw12 = data & 0xFFF;
      if (alignment === 4) raw12 = (data >> 4) & 0xFFF; // 12B_L
      else if (alignment === 8) raw12 = (data & 0xFF) << 4; // 8B_R
      var dhrAddr = ch === 1 ? 0x40007408 : 0x40007414;
      regs[dhrAddr] = raw12;
      _updateDacOutput(ch, raw12);
      return 0;
    }

    function _hal_dacGetValue(hdac, channel) {
      var ch = (channel === 16) ? 2 : 1;
      return regs[0x40007400 + (ch === 1 ? 0x2C : 0x30)] || 0;
    }

    // ── UART HAL Functions ──
    function _hal_uartInit(huart) {
      var base = _resolveUartBase(huart);
      regs[base + 0x0C] = (regs[base + 0x0C] || 0) | 0x200C; // UE | TE | RE
      if (typeof huart === 'object' && huart !== null) {
        huart.State = 1;
        if (huart.Init && huart.Init.BaudRate !== undefined) {
          var baud = Number(huart.Init.BaudRate);
          if (Number.isFinite(baud) && baud > 0 && (base === 0x40011000 || self.serialBaud == null)) {
            self.serialBaud = Math.round(baud);
          }
        }
      }
      return 0;
    }

    async function _hal_uartTransmit(uartHandle, data, size, timeout) {
      var bytes = null;
      if (typeof data === 'string') {
        bytes = [];
        var lim = (size !== undefined && size > 0 && size < data.length) ? size : data.length;
        for (var i = 0; i < lim; i++) bytes.push(data.charCodeAt(i) & 0xFF);
      } else if (Array.isArray(data) || data instanceof Uint8Array) {
        bytes = data;
      } else if (typeof data === 'number') {
        bytes = [data & 0xFF];
      }

      if (bytes && self._serialLog) {
        var count = (size !== undefined && size > 0 && size < bytes.length) ? size : bytes.length;
        for (var j = 0; j < count; j++) {
          var v = bytes[j];
          var ch = typeof v === 'string' ? v.charCodeAt(0) : (Number(v) & 0xFF);
          if (ch === 0 && typeof v === 'string') break;
          self._serialLog(String.fromCharCode(ch));
        }
      }
      return 0;
    }

    async function _hal_uartReceive(uartHandle, pData, size, timeout) {
      var base = _resolveUartBase(uartHandle);
      var wanted = Math.max(1, Number(size) || 1);
      var maxWait = (timeout === undefined || timeout === 0xFFFFFFFF) ? 5000 : Math.max(0, Number(timeout));
      var start = self.simTime || 0;
      var collected = [];

      while (collected.length < wanted) {
        if (_uartHasRx(base)) {
          collected.push(_uartPopRx(base));
          continue;
        }
        if (((self.simTime || 0) - start) >= maxWait || !self.isRunning) {
          break;
        }
        if (self._a && self._a.delay) await self._a.delay(5);
        else await new Promise(function (r) { setTimeout(r, 5); });
      }

      if (collected.length === 0) return 3; // HAL_TIMEOUT

      if (Array.isArray(pData)) {
        for (var i = 0; i < collected.length; i++) pData[i] = collected[i];
      } else if (typeof pData === 'object' && pData !== null) {
        pData.value = collected.length === 1 ? collected[0] : String.fromCharCode.apply(null, collected);
      }
      return collected.length >= wanted ? 0 : 3;
    }

    function _hal_uartReceiveIT(uartHandle, pData, size) {
      var base = _resolveUartBase(uartHandle);
      uartItPending = { baseAddr: base, huart: uartHandle, pData: pData, size: Math.max(1, Number(size) || 1) };
      if (_uartHasRx(base) && UART_RX_FIFOS[base].length >= uartItPending.size) {
        self._stm32_onSerialInput('');
      }
      return 0;
    }

    function _stm32_printf(fmt) {
      if (self._a && typeof self._a.snprintf === 'function') {
        var args = Array.prototype.slice.call(arguments, 1);
        var buf = { val: '' };
        self._a.snprintf.apply(null, [buf, 1024, fmt].concat(args));
        if (self._serialLog) self._serialLog(buf.val);
        return buf.val.length;
      }
      if (self._serialLog) self._serialLog(String(fmt));
      return String(fmt).length;
    }

    // ── SPI HAL & Register Helpers ──
    function _spiBitBangByte(txByte) {
      // Clock 8 bits MSB-first on D13 (SCK=PI1), D11 (MOSI=PE5), D12 (MISO=PE6)
      var tx = txByte & 0xFF;
      var rx = 0;
      for (var b = 7; b >= 0; b--) {
        self.pinStates['pin_13'] = 0;
        self._emitPinChange('pin_13', 0);
        var bit = (tx >> b) & 1;
        self.pinStates['pin_11'] = bit;
        self._emitPinChange('pin_11', bit);
        self.pinStates['pin_13'] = 1;
        self._emitPinChange('pin_13', 1);
        var miso = self.pinStates['pin_12'] ? 1 : 0;
        rx = (rx << 1) | miso;
      }
      self.pinStates['pin_13'] = 0;
      self._emitPinChange('pin_13', 0);
      return rx & 0xFF;
    }

    function _resolveSpiBase(hspi) {
      if (typeof hspi === 'object' && hspi && hspi.Instance) {
        if (hspi.Instance === 'SPI2' || hspi.Instance === 0x40003800) return 0x40003800;
        if (hspi.Instance === 'SPI3' || hspi.Instance === 0x40003C00) return 0x40003C00;
        if (hspi.Instance === 'SPI4' || hspi.Instance === 0x40013400) return 0x40013400;
      }
      return 0x40013000;
    }

    function _hal_spiInit(hspi) {
      var base = _resolveSpiBase(hspi);
      regs[base + 0x00] = (regs[base + 0x00] || 0) | (1 << 6); // SPE
      if (typeof hspi === 'object' && hspi !== null) hspi.State = 1;
      return 0;
    }

    function _hal_spiTransmit(hspi, pData, size, timeout) {
      var base = _resolveSpiBase(hspi);
      var arr = Array.isArray(pData) || pData instanceof Uint8Array ? pData : (typeof pData === 'string' ? pData.split('').map(function (c) { return c.charCodeAt(0); }) : [Number(pData) || 0]);
      var len = Math.min(arr.length, Number(size) || arr.length);
      for (var i = 0; i < len; i++) {
        spiRxBytes[base] = _spiBitBangByte(arr[i]);
      }
      return 0;
    }

    function _hal_spiReceive(hspi, pData, size, timeout) {
      var base = _resolveSpiBase(hspi);
      var len = Math.max(1, Number(size) || 1);
      var out = [];
      for (var i = 0; i < len; i++) {
        var r = _spiBitBangByte(0xFF);
        spiRxBytes[base] = r;
        out.push(r);
      }
      if (Array.isArray(pData)) {
        for (var j = 0; j < out.length; j++) pData[j] = out[j];
      } else if (typeof pData === 'object' && pData !== null) {
        pData.value = out.length === 1 ? out[0] : out;
      }
      return 0;
    }

    function _hal_spiTransmitReceive(hspi, pTxData, pRxData, size, timeout) {
      var base = _resolveSpiBase(hspi);
      var tx = Array.isArray(pTxData) || pTxData instanceof Uint8Array ? pTxData : [Number(pTxData) || 0];
      var len = Math.max(1, Number(size) || tx.length);
      for (var i = 0; i < len; i++) {
        var r = _spiBitBangByte(tx[i] !== undefined ? tx[i] : 0xFF);
        spiRxBytes[base] = r;
        if (Array.isArray(pRxData)) pRxData[i] = r;
      }
      return 0;
    }

    // ── I2C HAL & Canvas Device Bus ──
    function _i2cFindCanvasDevices() {
      var canvas = window.CircuitCanvas;
      return (canvas && Array.isArray(canvas.components)) ? canvas.components : [];
    }

    function _i2cFetchDeviceRegs(addr7, regAddr, count) {
      var comps = _i2cFindCanvasDevices();
      var qty = Math.max(1, Number(count) || 1);
      var start = Number(regAddr) || 0;

      // 0x68: MPU6050 or DS3231
      if (addr7 === 0x68) {
        var hasMpu = comps.some(function (c) { return c.type === 'mpu6050'; });
        var hasDs = comps.some(function (c) { return c.type === 'ds3231'; });
        if (hasDs && (!hasMpu || (start >= 0x00 && start <= 0x13)) && typeof self._ds3231ReadRegs === 'function') {
          return self._ds3231ReadRegs(start, qty);
        }
        if (hasMpu && typeof self._mpuReadRegs === 'function') {
          return self._mpuReadRegs(start, qty);
        }
      }

      // 0x23: BH1750 ambient light sensor
      if (addr7 === 0x23) {
        var bh = comps.find(function (c) { return c.type === 'bh1750'; });
        if (bh) {
          var lux = (bh.runtimeState && bh.runtimeState.lux !== undefined) ? bh.runtimeState.lux : (bh.props ? bh.props.lux : 400);
          var rawLux = Math.max(0, Math.min(65535, Math.round(Number(lux) * 1.2)));
          return [(rawLux >> 8) & 0xFF, rawLux & 0xFF].slice(0, qty);
        }
      }

      // 0x76 / 0x77: BME280 / BMP280
      if (addr7 === 0x76 || addr7 === 0x77) {
        var bme = comps.find(function (c) { return c.type === 'bme280' || c.type === 'bmp280'; });
        if (bme) {
          var rs = bme.runtimeState || {};
          var pr = bme.props || {};
          var temp = Number(rs.temperature !== undefined ? rs.temperature : (pr.temperature !== undefined ? pr.temperature : 25));
          var pres = Number(rs.pressure !== undefined ? rs.pressure : (pr.pressure !== undefined ? pr.pressure : 1013.25));
          var hum = Number(rs.humidity !== undefined ? rs.humidity : (pr.humidity !== undefined ? pr.humidity : 50));
          var chipId = bme.type === 'bme280' ? 0x60 : 0x58;
          if (start === 0xD0) return [chipId];
          // Encoded synthetic telemetry registers 0xF7..0xFE or raw values
          var outB = [];
          for (var i = 0; i < qty; i++) {
            var r = (start + i) & 0xFF;
            if (r === 0xD0) outB.push(chipId);
            else if (r === 0xFA) outB.push(Math.round(temp) & 0xFF);
            else if (r === 0xF7) outB.push((Math.round(pres) >> 8) & 0xFF);
            else if (r === 0xF8) outB.push(Math.round(pres) & 0xFF);
            else if (r === 0xFD) outB.push(Math.round(hum) & 0xFF);
            else outB.push((i2cRegMem[addr7] && i2cRegMem[addr7][r]) || 0);
          }
          return outB;
        }
      }

      // 0x40..0x45: INA219 current/power monitor
      if (addr7 === 0x40 || addr7 === 0x41 || addr7 === 0x44 || addr7 === 0x45) {
        var ina = comps.find(function (c) {
          return c.type === 'ina219' && Number((c.runtimeState && c.runtimeState.address !== undefined) ? c.runtimeState.address : (c.props && c.props.address !== undefined ? c.props.address : 0x40)) === addr7;
        });
        if (ina) {
          var irs = ina.runtimeState || {};
          var ipr = ina.props || {};
          var rShunt = Math.max(0.001, Number(irs.shuntResistance !== undefined ? irs.shuntResistance : (ipr.shuntResistance !== undefined ? ipr.shuntResistance : 0.1)) || 0.1);
          var powered = irs.powered !== false;
          var sleep = Boolean(irs.powerSave);
          var busV = powered ? Math.max(0, Number(irs.voltage !== undefined ? irs.voltage : (ipr.voltage !== undefined ? ipr.voltage : 5.0))) : 0;
          var curMa = (powered && !sleep) ? Number(irs.current !== undefined ? irs.current : (ipr.current !== undefined ? ipr.current : 100)) : 0;
          var shuntMv = (powered && !sleep) ? Number(irs.shuntVoltage !== undefined ? irs.shuntVoltage : (curMa * rShunt)) : 0;
          var pwrMw = (powered && !sleep) ? Number(irs.power !== undefined ? irs.power : (busV * Math.abs(curMa))) : 0;
          var cal = Number(irs._i2cCalWritten !== undefined ? irs._i2cCalWritten : (irs.calValue !== undefined ? irs.calValue : 4096));
          var curLsbMa = cal > 0 ? (40.96 / (cal * rShunt)) : 0;
          var pwrLsbMw = 20 * curLsbMa;
          var val16 = 0;
          if (start === 0x00) {
            val16 = irs._i2cConfigReg !== undefined ? irs._i2cConfigReg : (sleep ? 0x3998 : 0x399F);
          } else if (start === 0x01) {
            val16 = Math.max(-32768, Math.min(32767, Math.round(shuntMv * 100))) & 0xFFFF;
          } else if (start === 0x02) {
            var bd = Math.max(0, Math.min(0x1FFF, Math.round((busV * 1000) / 4)));
            val16 = ((bd << 3) & 0xFFF8) | 0x0002 | (irs.overflow ? 0x0001 : 0x0000);
          } else if (start === 0x03) {
            val16 = pwrLsbMw > 0 ? (Math.max(0, Math.min(65535, Math.round(pwrMw / pwrLsbMw))) & 0xFFFF) : 0;
          } else if (start === 0x04) {
            val16 = curLsbMa > 0 ? (Math.max(-32768, Math.min(32767, Math.round(curMa / curLsbMa))) & 0xFFFF) : 0;
          } else if (start === 0x05) {
            val16 = cal & 0xFFFF;
          }
          return [(val16 >> 8) & 0xFF, val16 & 0xFF].slice(0, qty);
        }
      }

      // 0x29: VL53L0X ToF distance
      if (addr7 === 0x29) {
        var vl = comps.find(function (c) { return c.type === 'vl53l0x'; });
        if (vl) {
          var vrs = vl.runtimeState || {};
          var vpr = vl.props || {};
          var dist = Number(vrs.distance !== undefined ? vrs.distance : (vpr.distance !== undefined ? vpr.distance : 150));
          if (start === 0xC0) return [0xEE];
          var dRaw = Math.max(0, Math.min(65535, Math.round(dist)));
          return [(dRaw >> 8) & 0xFF, dRaw & 0xFF].slice(0, qty);
        }
      }

      // Generic per-address memory map fallback
      var mem = i2cRegMem[addr7] || {};
      var res = [];
      for (var j = 0; j < qty; j++) {
        res.push(mem[(start + j) & 0xFF] || 0);
      }
      return res;
    }

    function _hal_i2cInit(hi2c) {
      if (typeof hi2c === 'object' && hi2c !== null) hi2c.State = 1;
      return 0;
    }

    function _hal_i2cIsDeviceReady(hi2c, devAddress, trials, timeout) {
      var addr7 = (Number(devAddress) >> 1) & 0x7F;
      var comps = _i2cFindCanvasDevices();
      if (addr7 === 0x68 && comps.some(function (c) { return c.type === 'mpu6050' || c.type === 'ds3231'; })) return 0;
      if (addr7 === 0x23 && comps.some(function (c) { return c.type === 'bh1750'; })) return 0;
      if ((addr7 === 0x76 || addr7 === 0x77) && comps.some(function (c) { return c.type === 'bme280' || c.type === 'bmp280'; })) return 0;
      if ((addr7 === 0x40 || addr7 === 0x41 || addr7 === 0x44 || addr7 === 0x45) && comps.some(function (c) {
        return c.type === 'ina219' && Number((c.runtimeState && c.runtimeState.address !== undefined) ? c.runtimeState.address : (c.props && c.props.address !== undefined ? c.props.address : 0x40)) === addr7;
      })) return 0;
      if (addr7 === 0x29 && comps.some(function (c) { return c.type === 'vl53l0x'; })) return 0;
      if (addr7 === 0x3C && comps.some(function (c) { return c.type === 'oled_ssd1306' || c.type === 'ssd1306'; })) return 0;
      if ((addr7 === 0x27 || addr7 === 0x3F) && comps.some(function (c) { return c.type === 'lcd1602_i2c' || c.type === 'lcd_i2c'; })) return 0;
      if (i2cRegMem[addr7]) return 0;
      return 1; // HAL_ERROR (NACK)
    }

    function _hal_i2cMasterTransmit(hi2c, devAddress, pData, size, timeout) {
      var addr7 = (Number(devAddress) >> 1) & 0x7F;
      var arr = Array.isArray(pData) || pData instanceof Uint8Array ? pData : [Number(pData) || 0];
      var len = Math.min(arr.length, Number(size) || arr.length);
      if (len > 0) {
        i2cState.addr = addr7;
        i2cState.regPtr = arr[0] & 0xFF;
        self._wireRegPtr = i2cState.regPtr;
        if (!i2cRegMem[addr7]) i2cRegMem[addr7] = {};
        for (var i = 1; i < len; i++) {
          i2cRegMem[addr7][(i2cState.regPtr + i - 1) & 0xFF] = arr[i] & 0xFF;
        }
      }
      return 0;
    }

    function _hal_i2cMasterReceive(hi2c, devAddress, pData, size, timeout) {
      var addr7 = (Number(devAddress) >> 1) & 0x7F;
      var qty = Math.max(1, Number(size) || 1);
      var bytes = _i2cFetchDeviceRegs(addr7, i2cState.regPtr || 0, qty);
      if (Array.isArray(pData)) {
        for (var i = 0; i < bytes.length; i++) pData[i] = bytes[i];
      } else if (typeof pData === 'object' && pData !== null) {
        pData.value = bytes.length === 1 ? bytes[0] : bytes;
      }
      return 0;
    }

    function _hal_i2cMemWrite(hi2c, devAddress, memAddress, memAddSize, pData, size, timeout) {
      var addr7 = (Number(devAddress) >> 1) & 0x7F;
      var memStart = Number(memAddress) & 0xFF;
      var arr = Array.isArray(pData) || pData instanceof Uint8Array ? pData : [Number(pData) || 0];
      var len = Math.min(arr.length, Number(size) || arr.length);
      if (!i2cRegMem[addr7]) i2cRegMem[addr7] = {};
      for (var i = 0; i < len; i++) {
        i2cRegMem[addr7][(memStart + i) & 0xFF] = arr[i] & 0xFF;
      }
      return 0;
    }

    function _hal_i2cMemRead(hi2c, devAddress, memAddress, memAddSize, pData, size, timeout) {
      var addr7 = (Number(devAddress) >> 1) & 0x7F;
      var memStart = Number(memAddress) & 0xFF;
      var qty = Math.max(1, Number(size) || 1);
      var bytes = _i2cFetchDeviceRegs(addr7, memStart, qty);
      if (Array.isArray(pData)) {
        for (var i = 0; i < bytes.length; i++) pData[i] = bytes[i];
      } else if (typeof pData === 'object' && pData !== null) {
        pData.value = bytes.length === 1 ? bytes[0] : bytes;
      }
      return 0;
    }

    // ── RTC, RNG, IWDG, CRC HAL Functions ──
    function _hal_rtcInit(hrtc) {
      if (typeof hrtc === 'object' && hrtc !== null) hrtc.State = 1;
      return 0;
    }

    function _hal_rtcSetTime(hrtc, sTime, format) {
      if (typeof sTime === 'object' && sTime !== null) {
        var bcd = format === 1;
        rtcState.hours = bcd ? _fromBcd(sTime.Hours || 0) : (Number(sTime.Hours) || 0);
        rtcState.minutes = bcd ? _fromBcd(sTime.Minutes || 0) : (Number(sTime.Minutes) || 0);
        rtcState.seconds = bcd ? _fromBcd(sTime.Seconds || 0) : (Number(sTime.Seconds) || 0);
        rtcState.lastSyncMs = self.simTime || 0;
      }
      return 0;
    }

    function _hal_rtcGetTime(hrtc, sTime, format) {
      _syncRtcFromSimTime();
      if (typeof sTime === 'object' && sTime !== null) {
        var bcd = format === 1;
        sTime.Hours = bcd ? _toBcd(rtcState.hours) : rtcState.hours;
        sTime.Minutes = bcd ? _toBcd(rtcState.minutes) : rtcState.minutes;
        sTime.Seconds = bcd ? _toBcd(rtcState.seconds) : rtcState.seconds;
      }
      return 0;
    }

    function _hal_rtcSetDate(hrtc, sDate, format) {
      if (typeof sDate === 'object' && sDate !== null) {
        var bcd = format === 1;
        rtcState.year = bcd ? _fromBcd(sDate.Year || 26) : (Number(sDate.Year) || 26);
        rtcState.month = bcd ? _fromBcd(sDate.Month || 1) : (Number(sDate.Month) || 1);
        rtcState.date = bcd ? _fromBcd(sDate.Date || 1) : (Number(sDate.Date) || 1);
        rtcState.weekDay = Number(sDate.WeekDay) || 1;
        rtcState.lastSyncMs = self.simTime || 0;
      }
      return 0;
    }

    function _hal_rtcGetDate(hrtc, sDate, format) {
      _syncRtcFromSimTime();
      if (typeof sDate === 'object' && sDate !== null) {
        var bcd = format === 1;
        sDate.Year = bcd ? _toBcd(rtcState.year) : rtcState.year;
        sDate.Month = bcd ? _toBcd(rtcState.month) : rtcState.month;
        sDate.Date = bcd ? _toBcd(rtcState.date) : rtcState.date;
        sDate.WeekDay = rtcState.weekDay;
      }
      return 0;
    }

    function _hal_rngInit(hrng) {
      if (typeof hrng === 'object' && hrng !== null) hrng.State = 1;
      return 0;
    }

    function _hal_rngGenerate(hrng, pRandom32bit) {
      var v = (Math.random() * 0x100000000) >>> 0;
      regs[0x50060808] = v;
      if (typeof pRandom32bit === 'object' && pRandom32bit !== null) {
        pRandom32bit.value = v;
      }
      return 0;
    }

    function _hal_iwdgInit(hiwdg) {
      var pr = (hiwdg && hiwdg.Init && hiwdg.Init.Prescaler !== undefined) ? hiwdg.Init.Prescaler : 0;
      var rlr = (hiwdg && hiwdg.Init && hiwdg.Init.Reload !== undefined) ? hiwdg.Init.Reload : 4095;
      regs[0x40003004] = pr;
      regs[0x40003008] = rlr;
      _writeReg(0x40003000, 0xCCCC);
      return 0;
    }

    function _hal_iwdgRefresh(hiwdg) {
      _writeReg(0x40003000, 0xAAAA);
      return 0;
    }

    function _crc32Step(crc, word32) {
      crc = (crc ^ (word32 >>> 0)) >>> 0;
      for (var i = 0; i < 32; i++) {
        if (crc & 0x80000000) crc = ((crc << 1) ^ 0x04C11DB7) >>> 0;
        else crc = (crc << 1) >>> 0;
      }
      return crc >>> 0;
    }

    function _hal_crcInit(hcrc) {
      regs[0x40023000] = 0xFFFFFFFF;
      if (typeof hcrc === 'object' && hcrc !== null) hcrc.State = 1;
      return 0;
    }

    function _hal_crcCalculate(hcrc, pBuffer, bufferLength) {
      var crc = 0xFFFFFFFF;
      var arr = Array.isArray(pBuffer) ? pBuffer : [Number(pBuffer) || 0];
      var len = Math.min(arr.length, Number(bufferLength) || arr.length);
      for (var i = 0; i < len; i++) {
        crc = _crc32Step(crc, arr[i]);
      }
      regs[0x40023000] = crc >>> 0;
      return crc >>> 0;
    }

    function _hal_crcAccumulate(hcrc, pBuffer, bufferLength) {
      var crc = regs[0x40023000] !== undefined ? regs[0x40023000] : 0xFFFFFFFF;
      var arr = Array.isArray(pBuffer) ? pBuffer : [Number(pBuffer) || 0];
      var len = Math.min(arr.length, Number(bufferLength) || arr.length);
      for (var i = 0; i < len; i++) {
        crc = _crc32Step(crc, arr[i]);
      }
      regs[0x40023000] = crc >>> 0;
      return crc >>> 0;
    }

    function _errorHandler() {}
    function _noop() {}

    function _hal_getTick() {
      return Math.floor(self.simTime || self._stm32_tick || 0);
    }

    function _hal_incTick() {
      self._stm32_tick = (self._stm32_tick || 0) + 1;
    }

    // ── TFT LCD Helpers ──
    function _tftPower(on) {
      if (self._emitEvent) self._emitEvent('tft_power', { on: !!on });
    }
    function _tftFillScreen(color) {
      if (self._emitEvent) self._emitEvent('tft_draw', { op: 'fillScreen', color: color });
    }
    function _tftDrawPixel(x, y, color) {
      if (self._emitEvent) self._emitEvent('tft_draw', { op: 'pixel', x: x, y: y, color: color });
    }
    function _tftFillRect(x, y, w, h, color) {
      if (self._emitEvent) self._emitEvent('tft_draw', { op: 'fillRect', x: x, y: y, w: w, h: h, color: color });
    }
    function _tftDrawRect(x, y, w, h, color) {
      if (self._emitEvent) self._emitEvent('tft_draw', { op: 'rect', x: x, y: y, w: w, h: h, color: color });
    }
    function _tftFillCircle(x, y, r, color) {
      if (self._emitEvent) self._emitEvent('tft_draw', { op: 'fillCircle', x: x, y: y, r: r, color: color });
    }
    function _tftDrawCircle(x, y, r, color) {
      if (self._emitEvent) self._emitEvent('tft_draw', { op: 'circle', x: x, y: y, r: r, color: color });
    }
    function _tftDrawLine(x0, y0, x1, y1, color) {
      if (self._emitEvent) self._emitEvent('tft_draw', { op: 'line', x0: x0, y0: y0, x1: x1, y1: y1, color: color });
    }
    function _tftPrint(x, y, text, fg, bg, size) {
      if (self._emitEvent) self._emitEvent('tft_draw', { op: 'print', x: x, y: y, text: String(text), fg: fg || 0xFFFF, bg: bg || 0x0000, size: size || 1 });
    }

    // ── Ethernet HAL ──
    function _hal_ethInit(heth) {
      var board = _getStm32Board();
      var isConnected = board && board.props ? (board.props.cableConnected !== false && board.props.cableConnected !== 0) : true;
      var ipStr = (board && board.props && board.props.ipAddress) || '192.168.1.178';
      var macStr = (board && board.props && board.props.mac) || '00:80:E1:00:00:01';

      if (!self._ethernet) {
        var IPAddress = (window.ArduinoLibs && window.ArduinoLibs.Ethernet && typeof window.IPAddress === 'function') ? window.IPAddress : null;
        self._ethernet = {
          csPin: 0,
          macStr: macStr,
          ip: IPAddress ? new IPAddress(ipStr) : ipStr,
          gateway: IPAddress ? new IPAddress('192.168.1.1') : '192.168.1.1',
          subnet: IPAddress ? new IPAddress('255.255.255.0') : '255.255.255.0',
          dns: IPAddress ? new IPAddress('192.168.1.1') : '192.168.1.1',
          initialized: true,
          pendingClients: [],
          activeSockets: {},
        };
      } else {
        self._ethernet.initialized = true;
      }

      if (window._ethernetBus && board) {
        var currentIp = (self._ethernet && self._ethernet.ip) ? self._ethernet.ip : ipStr;
        var currentIpStr = (currentIp && typeof currentIp.toString === 'function' && currentIp.toString() !== '[object Object]') ? currentIp.toString() : String(currentIp || ipStr);
        window._ethernetBus.devices[board.id] = {
          id: board.id,
          type: 'stm32f746_disco',
          ip: currentIpStr,
          mac: macStr,
          cableConnected: isConnected,
          lastActivity: Date.now(),
        };
      }

      if (typeof heth === 'object' && heth !== null) heth.State = 1;

      if (self._serialLog) {
        self._serialLog('[STM32 HAL ETH] 10/100 Ethernet MAC Initialized (RMII LAN8742A)\n', 'system');
        self._serialLog('  MAC: ' + macStr + ' | IP: ' + ipStr + ' | Cable: ' + (isConnected ? 'CONNECTED (100 Mbps)' : 'UNPLUGGED') + '\n', 'system');
      }
      return 0;
    }

    function _hal_ethDeInit(heth) {
      if (typeof heth === 'object' && heth !== null) heth.State = 0;
      return 0;
    }

    function _hal_ethStart(heth) {
      if (typeof heth === 'object' && heth !== null) heth.State = 2;
      return 0;
    }

    function _hal_ethStop(heth) {
      if (typeof heth === 'object' && heth !== null) heth.State = 1;
      return 0;
    }

    function _hal_ethReadPHYRegister(heth, phyReg, pRegVal) {
      var board = _getStm32Board();
      var isConnected = board && board.props ? (board.props.cableConnected !== false && board.props.cableConnected !== 0) : true;
      var val = 0x7849;
      if (isConnected) val |= 0x0024;
      else val &= ~0x0004;
      if (typeof pRegVal === 'object' && pRegVal !== null) pRegVal.value = val;
      return val;
    }

    function _hal_ethWritePHYRegister() { return 0; }

    function _hal_ethGetReceivedFrame() {
      var board = _getStm32Board();
      var isConnected = board && board.props ? (board.props.cableConnected !== false && board.props.cableConnected !== 0) : true;
      if (!isConnected) return 1;
      if (board) board._lastEthActivity = Date.now();
      return 0;
    }

    function _hal_ethTransmitFrame(heth, frameLength) {
      var board = _getStm32Board();
      var isConnected = board && board.props ? (board.props.cableConnected !== false && board.props.cableConnected !== 0) : true;
      if (!isConnected) return 1;
      if (board) board._lastEthActivity = Date.now();
      if (window.NetworkPacketBus && typeof window.NetworkPacketBus.logPacket === 'function') {
        window.NetworkPacketBus.logPacket({
          protocol: 'ethernet',
          from: (board && board.props && board.props.label) || 'STM32F746',
          to: 'Broadcast',
          len: frameLength || 64,
          payload: 'ETH FRAME (' + (frameLength || 64) + ' bytes)',
          status: 'OK',
        });
      }
      return 0;
    }

    function _hal_ethGetState(heth) {
      return (typeof heth === 'object' && heth && heth.State !== undefined) ? heth.State : 1;
    }

    // ── Touchscreen FT5336 & User Button B1 BSP ──
    function _bsp_tsInit(xSize, ySize) {
      if (self._serialLog) {
        self._serialLog('[STM32 BSP] Capacitive Touchscreen Initialized (' + (xSize || 480) + 'x' + (ySize || 272) + ', FT5336)\n', 'system');
      }
      return 0;
    }

    function _bsp_tsGetState(tsState) {
      var board = _getStm32Board();
      var ts = (board && board.runtimeState && board.runtimeState.touchState) || { touched: false, touchDetected: 0, x: 0, y: 0 };
      var isTouched = ts.touched ? 1 : 0;
      if (typeof tsState === 'object' && tsState !== null) {
        tsState.touchDetected = isTouched;
        tsState.touchX = [ts.x || 0];
        tsState.touchY = [ts.y || 0];
        tsState.x = ts.x || 0;
        tsState.y = ts.y || 0;
      }
      return isTouched ? 0 : 1;
    }

    function _bsp_pbInit() { return 0; }

    function _bsp_pbGetState() {
      var board = _getStm32Board();
      if (board && board.runtimeState && board.runtimeState._userBtnPressed) return 1;
      var ps = (self.pinStates && (self.pinStates['pin_USER_BTN'] || self.pinStates['pin_PI11'])) ||
               (window.ArduinoSim && window.ArduinoSim.pinStates && (window.ArduinoSim.pinStates['pin_USER_BTN'] || window.ArduinoSim.pinStates['pin_PI11'])) || 0;
      return ps > 0 ? 1 : 0;
    }

    // ── MicroSD FATFS & BSP SD APIs ──
    function _bsp_sdInit() {
      var board = _getStm32Board();
      var isInserted = board && board.props ? (board.props.cardInserted !== false && board.props.cardInserted !== 0) : true;
      if (!isInserted) {
        if (self._serialLog) self._serialLog('[STM32 BSP SD] Error: MicroSD card not inserted (slot empty)\n', 'system');
        return 1;
      }
      if (self._serialLog) self._serialLog('[STM32 BSP SD] MicroSD Card Initialized (4-bit SDMMC, High Speed)\n', 'system');
      return 0;
    }

    function _bsp_sdGetCardState() {
      var board = _getStm32Board();
      var isInserted = board && board.props ? (board.props.cardInserted !== false && board.props.cardInserted !== 0) : true;
      return isInserted ? 0 : 1;
    }

    function _f_mount(fs, path) {
      var board = _getStm32Board();
      var isInserted = board && board.props ? (board.props.cardInserted !== false && board.props.cardInserted !== 0) : true;
      if (!isInserted) {
        if (self._serialLog) self._serialLog('[FatFs] f_mount failed: No filesystem / card ejected\n', 'error');
        return 3;
      }
      if (self._serialLog) self._serialLog('[FatFs] Volume mounted successfully at "' + (path || '') + '"\n', 'system');
      return 0;
    }

    function _f_open(fil, path, mode) {
      var cleanPath = String(path || '').replace(/^[0-9]:\//, '').replace(/"/g, '');
      var board = _getStm32Board();
      var isInserted = board && board.props ? (board.props.cardInserted !== false && board.props.cardInserted !== 0) : true;
      if (!isInserted) return 3;

      if (!self._sdFiles) self._sdFiles = {};
      if (board && board.runtimeState && board.runtimeState.uploadedFiles) {
        var up = board.runtimeState.uploadedFiles;
        Object.keys(up).forEach(function (k) {
          if (!self._sdFiles[k]) {
            var data = up[k];
            var str = data instanceof Uint8Array ? new TextDecoder().decode(data) : String(data);
            self._sdFiles[k] = { name: k, data: str, pos: 0, length: str.length };
          }
        });
      }

      if (!self._sdFiles[cleanPath] || (mode & 0x08)) {
        self._sdFiles[cleanPath] = { name: cleanPath, data: '', pos: 0, length: 0 };
      }
      if (typeof fil === 'object' && fil !== null) {
        fil._name = cleanPath;
        fil._pos = 0;
        fil._mode = mode;
      }
      if (self._serialLog) self._serialLog('[FatFs] f_open: "' + cleanPath + '" mode=' + mode + '\n', 'data');
      return 0;
    }

    function _f_write(fil, buff, btw, bw) {
      if (!fil || !fil._name) return 1;
      var f = self._sdFiles && self._sdFiles[fil._name];
      if (!f) return 1;
      var text = (typeof buff === 'string') ? buff : (buff instanceof Uint8Array ? new TextDecoder().decode(buff) : String(buff));
      if (btw !== undefined && btw < text.length) text = text.slice(0, btw);
      var pos = fil._pos !== undefined ? fil._pos : f.data.length;
      f.data = f.data.slice(0, pos) + text + f.data.slice(pos + text.length);
      f.length = f.data.length;
      fil._pos = pos + text.length;
      f.pos = fil._pos;
      if (typeof bw === 'object' && bw !== null) bw.value = text.length;
      return 0;
    }

    function _f_read(fil, buff, btr, br) {
      if (!fil || !fil._name) return 1;
      var f = self._sdFiles && self._sdFiles[fil._name];
      if (!f) return 1;
      var pos = fil._pos !== undefined ? fil._pos : 0;
      var maxLen = btr !== undefined ? btr : (f.data.length - pos);
      var remaining = f.data.slice(pos, pos + maxLen);
      fil._pos = pos + remaining.length;
      f.pos = fil._pos;
      if (typeof buff === 'object' && buff !== null) {
        if (Array.isArray(buff)) {
          for (var i = 0; i < remaining.length; i++) buff[i] = remaining.charCodeAt(i);
        } else {
          buff.value = remaining;
        }
      }
      if (typeof br === 'object' && br !== null) br.value = remaining.length;
      return 0;
    }

    function _f_close(fil) {
      if (self._serialLog && fil && fil._name) {
        self._serialLog('[FatFs] f_close: "' + fil._name + '"\n', 'data');
      }
      return 0;
    }

    function _f_puts(str, fil) { return _f_write(fil, str, (str && str.length) || 0, null); }
    function _f_gets(buff, len, fil) { return _f_read(fil, buff, len, null); }

    // ── Hardware Timers & PWM ──
    var ACTIVE_TIMERS = {};
    var TIM_BASES = {
      TIM1: 0x40010000, TIM2: 0x40000000, TIM3: 0x40000400,
      TIM4: 0x40000800, TIM5: 0x40000C00, TIM6: 0x40001000,
      TIM7: 0x40001400, TIM8: 0x40010400, TIM9: 0x40014000,
      TIM10: 0x40014400, TIM11: 0x40014800, TIM12: 0x40001800,
      TIM13: 0x40001C00, TIM14: 0x40002000,
    };

    function _stopAllTimers() {
      Object.keys(ACTIVE_TIMERS).forEach(function (k) {
        if (ACTIVE_TIMERS[k] && ACTIVE_TIMERS[k].intervalId) {
          clearInterval(ACTIVE_TIMERS[k].intervalId);
        }
      });
      ACTIVE_TIMERS = {};
    }

    if (self) {
      var prevReset = self.reset;
      self.reset = function () {
        _stopAllTimers();
        if (typeof prevReset === 'function') prevReset.apply(self, arguments);
      };
      var prevStop = self.stop;
      self.stop = function () {
        _stopAllTimers();
        if (typeof prevStop === 'function') prevStop.apply(self, arguments);
      };
    }

    function _triggerTimer(timName, htim) {
      if (!self.isRunning) return;
      var base = TIM_BASES[timName] || 0x40000000;
      regs[base + 0x10] = (regs[base + 0x10] || 0) | 0x01; // TIM_SR_UIF

      var handle = htim || { Instance: timName };
      if (!_invokeCallback('HAL_TIM_PeriodElapsedCallback', handle)) {
        _invokeCallback(timName + '_IRQHandler');
      }
    }

    function _resolveTimName(inst) {
      if (typeof inst === 'string' && inst.length > 0) return inst;
      for (var name in TIM_BASES) {
        if (TIM_BASES[name] === inst) return name;
      }
      return String(inst || 'TIM2');
    }

    function _hal_timBaseInit(htim) {
      var timName = _resolveTimName(htim && htim.Instance);
      var base = TIM_BASES[timName] || 0x40000000;
      if (htim && htim.Init) {
        if (htim.Init.Prescaler !== undefined) regs[base + 0x28] = htim.Init.Prescaler;
        if (htim.Init.Period !== undefined) regs[base + 0x2C] = htim.Init.Period;
      }
      if (typeof htim === 'object' && htim !== null) htim.State = 1;
      return 0;
    }

    function _hal_timBaseStart(htim) {
      var timName = _resolveTimName(htim && htim.Instance);
      var base = TIM_BASES[timName] || 0x40000000;
      if (htim && htim.Init) {
        if (htim.Init.Prescaler !== undefined) regs[base + 0x28] = htim.Init.Prescaler;
        if (htim.Init.Period !== undefined) regs[base + 0x2C] = htim.Init.Period;
      }
      regs[base + 0x00] = (regs[base + 0x00] || 0) | 0x01;
      if (typeof htim === 'object' && htim !== null) htim.State = 2;
      return 0;
    }

    function _hal_timBaseStartIT(htim) {
      var timName = _resolveTimName(htim && htim.Instance);
      var base = TIM_BASES[timName] || 0x40000000;
      regs[base + 0x00] = (regs[base + 0x00] || 0) | 0x01;
      regs[base + 0x0C] = (regs[base + 0x0C] || 0) | 0x01;
      if (typeof htim === 'object' && htim !== null) htim.State = 2;

      var arr = (htim && htim.Init && htim.Init.Period !== undefined) ? htim.Init.Period : (regs[base + 0x2C] || 9999);
      var psc = (htim && htim.Init && htim.Init.Prescaler !== undefined) ? htim.Init.Prescaler : (regs[base + 0x28] || 10799);
      regs[base + 0x28] = psc;
      regs[base + 0x2C] = arr;

      var ms = Math.round(((psc + 1) * (arr + 1) / 108000000) * 1000);
      if (!Number.isFinite(ms) || ms <= 0) ms = 500;
      if (ms < 20) ms = 20;

      if (ACTIVE_TIMERS[timName] && ACTIVE_TIMERS[timName].intervalId) {
        clearInterval(ACTIVE_TIMERS[timName].intervalId);
      }

      ACTIVE_TIMERS[timName] = {
        intervalMs: ms,
        htim: htim,
        intervalId: setInterval(function () {
          _triggerTimer(timName, htim);
        }, ms),
      };

      if (self._serialLog) {
        self._serialLog('[STM32 HAL TIM] ' + timName + ' Base Start IT (' + ms + ' ms period)\n', 'system');
      }
      return 0;
    }

    function _hal_timBaseStop(htim) {
      var timName = _resolveTimName(htim && htim.Instance);
      var base = TIM_BASES[timName] || 0x40000000;
      regs[base + 0x00] = (regs[base + 0x00] || 0) & ~0x01;
      if (typeof htim === 'object' && htim !== null) htim.State = 1;
      return 0;
    }

    function _hal_timBaseStopIT(htim) {
      var timName = _resolveTimName(htim && htim.Instance);
      var base = TIM_BASES[timName] || 0x40000000;
      regs[base + 0x00] = (regs[base + 0x00] || 0) & ~0x01;
      regs[base + 0x0C] = (regs[base + 0x0C] || 0) & ~0x01;
      if (typeof htim === 'object' && htim !== null) htim.State = 1;
      if (ACTIVE_TIMERS[timName] && ACTIVE_TIMERS[timName].intervalId) {
        clearInterval(ACTIVE_TIMERS[timName].intervalId);
        delete ACTIVE_TIMERS[timName];
      }
      return 0;
    }

    function _hal_timPwmInit(htim) {
      return _hal_timBaseInit(htim);
    }

    function _hal_timPwmConfigChannel(htim, sConfig, channel) {
      var timName = _resolveTimName(htim && htim.Instance);
      var base = TIM_BASES[timName] || 0x40000800;
      var chIdx = Math.floor((Number(channel) || 0) / 4);
      if (chIdx >= 0 && chIdx <= 3 && sConfig && sConfig.Pulse !== undefined) {
        regs[base + 0x34 + chIdx * 4] = Number(sConfig.Pulse) || 0;
      }
      return 0;
    }

    function _hal_timPwmStart(htim, channel) {
      var timName = _resolveTimName(htim && htim.Instance);
      var base = TIM_BASES[timName] || 0x40000800;
      regs[base + 0x00] = (regs[base + 0x00] || 0) | 0x01;
      var chIdx = Math.floor((Number(channel) || 0) / 4);
      if (chIdx >= 0 && chIdx <= 3) {
        _applyTimerPwm(base, chIdx, regs[base + 0x34 + chIdx * 4] || 0);
      }
      return 0;
    }

    function _hal_timPwmStop(htim, channel) {
      var timName = _resolveTimName(htim && htim.Instance);
      var base = TIM_BASES[timName] || 0x40000800;
      var chIdx = Math.floor((Number(channel) || 0) / 4);
      if (chIdx >= 0 && chIdx <= 3) _applyTimerPwm(base, chIdx, 0);
      return 0;
    }

    function _hal_timSetCompare(htim, channel, compare) {
      var timName = _resolveTimName(htim && htim.Instance);
      var base = TIM_BASES[timName] || 0x40000800;
      var chIdx = Math.floor((Number(channel) || 0) / 4);
      if (chIdx >= 0 && chIdx <= 3) {
        regs[base + 0x34 + chIdx * 4] = Number(compare) || 0;
        _applyTimerPwm(base, chIdx, Number(compare) || 0);
      }
    }

    function _hal_timGetCompare(htim, channel) {
      var timName = _resolveTimName(htim && htim.Instance);
      var base = TIM_BASES[timName] || 0x40000800;
      var chIdx = Math.floor((Number(channel) || 0) / 4);
      return (chIdx >= 0 && chIdx <= 3) ? (regs[base + 0x34 + chIdx * 4] || 0) : 0;
    }

    function _hal_timSetAutoreload(htim, arr) {
      var timName = _resolveTimName(htim && htim.Instance);
      var base = TIM_BASES[timName] || 0x40000800;
      regs[base + 0x2C] = Number(arr) || 0;
    }

    function _hal_timGetCounter(htim) {
      var timName = _resolveTimName(htim && htim.Instance);
      var base = TIM_BASES[timName] || 0x40000000;
      return _readReg(base + 0x24);
    }

    // ── Live Register Viewer Snapshot ──
    self._stm32_getRegisters = function () {
      return {
        RCC_AHB1ENR: regs[0x40023830] || 0,
        RCC_APB1ENR: regs[0x40023840] || 0,
        RCC_APB2ENR: regs[0x40023844] || 0,
        GPIOA_ODR:   regs[0x40020014] || 0,
        GPIOD_ODR:   regs[0x40020C14] || 0,
        GPIOG_IDR:   _readReg(0x40021810),
        GPIOI_ODR:   regs[0x40022014] || 0,
        GPIOI_IDR:   _readReg(0x40022010),
        GPIOI_MODER: regs[0x40022000] || 0,
        USART1_SR:   _readReg(0x40011000),
        USART1_DR:   regs[0x40011004] || 0,
        ADC1_SR:     regs[0x40012000] || 0,
        ADC1_DR:     regs[0x4001204C] || 0,
        DAC_DHR12R1: regs[0x40007408] || 0,
        TIM2_CNT:    _readReg(0x40000024),
        TIM2_SR:     regs[0x40000010] || 0,
        TIM4_CCR1:   regs[0x40000834] || 0,
        SPI1_SR:     _readReg(0x40013008),
        I2C1_SR1:    _readReg(0x40005414),
        EXTI_IMR:    regs[0x40013C00] || 0,
        EXTI_PR:     regs[0x40013C14] || 0,
        RTC_TR:      _readReg(0x40002800),
        RNG_DR:      regs[0x50060808] || 0,
        SysTick_VAL: _readReg(0xE000E018),
      };
    };

    return {
      _regR: _readReg,
      _regW: _writeReg,
      _hal_gpioWrite: _hal_gpioWrite,
      _hal_gpioRead: _hal_gpioRead,
      _hal_gpioToggle: _hal_gpioToggle,
      _hal_gpioInit: _hal_gpioInit,
      _hal_gpioExtiIrqHandler: _hal_gpioExtiIrqHandler,
      _hal_gpioExtiGetIt: _hal_gpioExtiGetIt,
      _hal_gpioExtiClearIt: _hal_gpioExtiClearIt,
      _hal_nvicEnableIrq: _hal_nvicEnableIrq,
      _hal_nvicDisableIrq: _hal_nvicDisableIrq,
      _hal_nvicSystemReset: _hal_nvicSystemReset,
      _hal_delay: _hal_delay,
      _hal_init: _hal_init,
      _hal_systemClockConfig: _hal_systemClockConfig,
      _clkEnable: _clkEnable,
      _hal_adcInit: _hal_adcInit,
      _hal_adcConfigChannel: _hal_adcConfigChannel,
      _hal_adcStart: _hal_adcStart,
      _hal_adcStop: _hal_adcStop,
      _hal_adcGetValue: _hal_adcGetValue,
      _hal_adcPollForConversion: _hal_adcPollForConversion,
      _hal_dacInit: _hal_dacInit,
      _hal_dacConfigChannel: _hal_dacConfigChannel,
      _hal_dacStart: _hal_dacStart,
      _hal_dacStop: _hal_dacStop,
      _hal_dacSetValue: _hal_dacSetValue,
      _hal_dacGetValue: _hal_dacGetValue,
      _hal_uartInit: _hal_uartInit,
      _hal_uartTransmit: _hal_uartTransmit,
      _hal_uartReceive: _hal_uartReceive,
      _hal_uartReceiveIT: _hal_uartReceiveIT,
      _stm32_printf: _stm32_printf,
      _hal_spiInit: _hal_spiInit,
      _hal_spiTransmit: _hal_spiTransmit,
      _hal_spiReceive: _hal_spiReceive,
      _hal_spiTransmitReceive: _hal_spiTransmitReceive,
      _hal_i2cInit: _hal_i2cInit,
      _hal_i2cIsDeviceReady: _hal_i2cIsDeviceReady,
      _hal_i2cMasterTransmit: _hal_i2cMasterTransmit,
      _hal_i2cMasterReceive: _hal_i2cMasterReceive,
      _hal_i2cMemWrite: _hal_i2cMemWrite,
      _hal_i2cMemRead: _hal_i2cMemRead,
      _hal_rtcInit: _hal_rtcInit,
      _hal_rtcSetTime: _hal_rtcSetTime,
      _hal_rtcGetTime: _hal_rtcGetTime,
      _hal_rtcSetDate: _hal_rtcSetDate,
      _hal_rtcGetDate: _hal_rtcGetDate,
      _hal_rngInit: _hal_rngInit,
      _hal_rngGenerate: _hal_rngGenerate,
      _hal_iwdgInit: _hal_iwdgInit,
      _hal_iwdgRefresh: _hal_iwdgRefresh,
      _hal_crcInit: _hal_crcInit,
      _hal_crcCalculate: _hal_crcCalculate,
      _hal_crcAccumulate: _hal_crcAccumulate,
      _errorHandler: _errorHandler,
      _noop: _noop,
      _hal_getTick: _hal_getTick,
      _hal_incTick: _hal_incTick,
      _tftPower: _tftPower,
      _tftFillScreen: _tftFillScreen,
      _tftDrawPixel: _tftDrawPixel,
      _tftFillRect: _tftFillRect,
      _tftDrawRect: _tftDrawRect,
      _tftFillCircle: _tftFillCircle,
      _tftDrawCircle: _tftDrawCircle,
      _tftDrawLine: _tftDrawLine,
      _tftPrint: _tftPrint,
      _hal_ethInit: _hal_ethInit,
      _hal_ethDeInit: _hal_ethDeInit,
      _hal_ethStart: _hal_ethStart,
      _hal_ethStop: _hal_ethStop,
      _hal_ethReadPHYRegister: _hal_ethReadPHYRegister,
      _hal_ethWritePHYRegister: _hal_ethWritePHYRegister,
      _hal_ethGetReceivedFrame: _hal_ethGetReceivedFrame,
      _hal_ethTransmitFrame: _hal_ethTransmitFrame,
      _hal_ethGetState: _hal_ethGetState,
      _bsp_tsInit: _bsp_tsInit,
      _bsp_tsGetState: _bsp_tsGetState,
      _bsp_pbInit: _bsp_pbInit,
      _bsp_pbGetState: _bsp_pbGetState,
      _bsp_sdInit: _bsp_sdInit,
      _bsp_sdGetCardState: _bsp_sdGetCardState,
      _f_mount: _f_mount,
      _f_open: _f_open,
      _f_write: _f_write,
      _f_read: _f_read,
      _f_close: _f_close,
      _f_puts: _f_puts,
      _f_gets: _f_gets,
      _hal_timBaseInit: _hal_timBaseInit,
      _hal_timBaseStart: _hal_timBaseStart,
      _hal_timBaseStartIT: _hal_timBaseStartIT,
      _hal_timBaseStop: _hal_timBaseStop,
      _hal_timBaseStopIT: _hal_timBaseStopIT,
      _hal_timPwmInit: _hal_timPwmInit,
      _hal_timPwmConfigChannel: _hal_timPwmConfigChannel,
      _hal_timPwmStart: _hal_timPwmStart,
      _hal_timPwmStop: _hal_timPwmStop,
      _hal_timSetCompare: _hal_timSetCompare,
      _hal_timGetCompare: _hal_timGetCompare,
      _hal_timSetAutoreload: _hal_timSetAutoreload,
      _hal_timGetCounter: _hal_timGetCounter,
    };
  },
};
